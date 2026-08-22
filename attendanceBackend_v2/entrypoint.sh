#!/bin/sh

# Ensure settings module is defined
export DJANGO_SETTINGS_MODULE=attendance_system.settings
# Add subfolder to PYTHONPATH so api and attendance_system packages are found
export PYTHONPATH=$PYTHONPATH:/app/attendance_system

echo "Applying database migrations..."
python manage.py migrate --noinput

echo "Collecting static files..."
python manage.py collectstatic --noinput

echo "Starting Daphne server on port $PORT..."
daphne -b 0.0.0.0 -p $PORT attendance_system.asgi:application
