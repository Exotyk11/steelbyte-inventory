import re
with open('app.py', 'r', encoding='utf-8') as f:
    content = f.read()

# Replace item.get('updated_at', '') with item['updated_at']
content = content.replace("item.get('updated_at', '')", "item['updated_at']")

with open('app.py', 'w', encoding='utf-8') as f:
    f.write(content)

print('Fixed!')