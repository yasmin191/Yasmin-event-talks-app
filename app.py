import os
import time
import requests
import xml.etree.ElementTree as ET
import re
from flask import Flask, jsonify, render_template, request
from bs4 import BeautifulSoup

app = Flask(__name__)

# Constants
FEED_URL = "https://docs.cloud.google.com/feeds/bigquery-release-notes.xml"
CACHE_DURATION = 3600  # 1 hour in seconds

# Simple in-memory cache
cache = {
    "data": None,
    "last_fetched": 0
}

def parse_release_note_content(content_html, entry_id):
    """
    Parses the flat HTML content of a release note entry.
    Groups paragraphs and lists under their corresponding h3 headers (e.g. Feature, Issue, Changed).
    """
    if not content_html:
        return []
        
    soup = BeautifulSoup(content_html, 'html.parser')
    items = []
    current_category = None
    current_elements = []
    
    def add_current_item(cat, elems):
        if not cat and not elems:
            return
        
        # Build the HTML content of the item
        html_content = "".join(str(el) for el in elems)
        
        # Build clean text content for search and tweets
        # Format text, adding linebreaks where appropriate
        text_content = ""
        for el in elems:
            if el.name:
                text_content += el.get_text() + "\n"
        text_content = text_content.strip()
        # Clean up double/multiple spacing
        text_content = re.sub(r' +', ' ', text_content)
        text_content = re.sub(r'\n+', '\n', text_content)
        
        # Generate a unique sub-item ID
        item_id = f"{entry_id}-sub-{len(items)}"
        
        items.append({
            "id": item_id,
            "category": cat or "General",
            "html": html_content,
            "text": text_content
        })

    # Iterate through direct children
    for child in soup.contents:
        if child.name == 'h3':
            # Save the previous section before starting a new one
            if current_category or current_elements:
                add_current_item(current_category, current_elements)
            current_category = child.get_text().strip()
            current_elements = []
        elif child.name:
            current_elements.append(child)
            
    # Add the final section
    if current_category or current_elements:
        add_current_item(current_category, current_elements)
        
    return items

def fetch_and_parse_notes():
    """
    Fetches the BigQuery Release Notes RSS/Atom feed and parses it.
    """
    try:
        response = requests.get(FEED_URL, timeout=10)
        if response.status_code != 200:
            raise Exception(f"Failed to fetch feed: HTTP {response.status_code}")
            
        root = ET.fromstring(response.content)
        
        # Atom namespaces are usually http://www.w3.org/2005/Atom
        ns = ""
        match = re.match(r'({.*})', root.tag)
        if match:
            ns = match.group(1)
            
        entries = []
        for entry in root.findall(f'{ns}entry'):
            # Extract basic elements
            title_el = entry.find(f'{ns}title')
            id_el = entry.find(f'{ns}id')
            updated_el = entry.find(f'{ns}updated')
            
            # Find alternate link
            link = ""
            for l in entry.findall(f'{ns}link'):
                if l.attrib.get('rel') == 'alternate':
                    link = l.attrib.get('href', '')
                    break
            if not link and entry.find(f'{ns}link') is not None:
                link = entry.find(f'{ns}link').attrib.get('href', '')
                
            # Get content HTML
            content_el = entry.find(f'{ns}content')
            content_html = content_el.text if content_el is not None else ""
            
            entry_title = title_el.text.strip() if title_el is not None else "Unknown Date"
            entry_id = id_el.text.strip() if id_el is not None else entry_title.replace(" ", "_")
            updated_time = updated_el.text.strip() if updated_el is not None else ""
            
            # Parse sub-items
            sub_items = parse_release_note_content(content_html, entry_id)
            
            entries.append({
                "id": entry_id,
                "date": entry_title,
                "updated": updated_time,
                "link": link,
                "items": sub_items
            })
            
        return entries
    except Exception as e:
        print(f"Error fetching/parsing release notes: {e}")
        raise e

@app.route('/')
def index():
    return render_template('index.html')

@app.route('/api/release-notes')
def get_release_notes():
    force_refresh = request.args.get('refresh', 'false').lower() == 'true'
    now = time.time()
    
    # Return from cache if valid
    if not force_refresh and cache["data"] is not None and (now - cache["last_fetched"] < CACHE_DURATION):
        return jsonify({
            "notes": cache["data"],
            "cached": True,
            "last_fetched": cache["last_fetched"]
        })
        
    try:
        data = fetch_and_parse_notes()
        cache["data"] = data
        cache["last_fetched"] = now
        return jsonify({
            "notes": data,
            "cached": False,
            "last_fetched": now
        })
    except Exception as e:
        # If fetch fails but we have cached data, fallback to cache
        if cache["data"] is not None:
            return jsonify({
                "notes": cache["data"],
                "cached": True,
                "last_fetched": cache["last_fetched"],
                "warning": f"Could not refresh: {str(e)}. Using cached data."
            })
        return jsonify({"error": f"Failed to fetch release notes: {str(e)}"}), 500

if __name__ == '__main__':
    # Default Flask port is 5000
    app.run(debug=True, host='0.0.0.0', port=5000)
