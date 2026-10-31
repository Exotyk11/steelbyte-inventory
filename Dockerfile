FROM python:3.11-slim

WORKDIR /app

# Copy requirements and install dependencies
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Copy application files
COPY . .

# Ensure static and templates directories exist (explicit copy for clarity)
COPY static/ ./static/ 2>/dev/null || true
COPY templates/ ./templates/ 2>/dev/null || true

# Expose port 5000 for Flask
EXPOSE 5000

# Start Flask
CMD ["python", "app.py"]