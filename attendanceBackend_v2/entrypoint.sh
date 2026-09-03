#!/bin/sh

# Ensure settings module is defined
export DJANGO_SETTINGS_MODULE=attendance_system.settings
# Add subfolder to PYTHONPATH so api and attendance_system packages are found
export PYTHONPATH=$PYTHONPATH:/app/attendance_system

echo "Applying database migrations..."
python manage.py migrate --noinput

echo "Collecting static files..."
python manage.py collectstatic --noinput

PORT=${PORT:-8000}
WORKERS=${WEB_CONCURRENCY:-3}

echo "Starting Multi-Worker ASGI Server (Gunicorn + Uvicorn) with $WORKERS workers on port $PORT..."
exec gunicorn attendance_system.asgi:application \
    -k uvicorn.workers.UvicornWorker \
    --workers "$WORKERS" \
    --bind "0.0.0.0:$PORT" \
    --access-logfile - \
    --error-logfile -
