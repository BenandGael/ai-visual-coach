FROM manimcommunity/manim:stable

# Manim image usually defaults to a non-root user for security. 
# We switch to root only if we need to install python packages globally 
# or system-level tools.
USER root

WORKDIR /app

# Copy requirements and install dependencies
# Note: Manim image has pip installed.
# Copy requirements and install dependencies
# Note: Manim image has pip installed.

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Copy the application code
COPY . .

# Expose the Flask port
EXPOSE 8000

ENV PYTHONUNBUFFERED=1
ENV PYTHONDONTWRITEBYTECODE=1

# Run the application
CMD ["gunicorn", "--worker-class", "gthread", "--threads", "100", "-w", "1", "-b", "0.0.0.0:8000", "app:app", "--timeout", "300"]