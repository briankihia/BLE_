from django.core.management.base import BaseCommand
from django.utils import timezone
from api.models import AttendanceRecord
from channels.layers import get_channel_layer
from asgiref.sync import async_to_sync
import datetime

class Command(BaseCommand):
    help = 'Detects students who have left the session based on missed heartbeats (12+ minutes)'

    def handle(self, *args, **options):
        now = timezone.now()
        threshold = now - datetime.timedelta(minutes=12)

        # Find all records marked 'Present' where last_seen_at is older than 12 mins
        # Or where last_seen_at is null but the record was created > 12 mins ago (edge case)
        stale_records = AttendanceRecord.objects.filter(
            status='Present'
        ).filter(
            last_seen_at__lt=threshold
        ) | AttendanceRecord.objects.filter(
            status='Present',
            last_seen_at__isnull=True,
            timestamp__lt=threshold
        )

        count = stale_records.count()
        if count == 0:
            self.stdout.write(self.style.SUCCESS('No stale records found.'))
            return

        channel_layer = get_channel_layer()

        for record in stale_records:
            record.status = 'Left Early'
            
            # Calculate final duration
            end_time = record.last_seen_at or record.timestamp
            if record.timestamp and end_time:
                duration = int((end_time - record.timestamp).total_seconds() / 60)
                record.total_duration = duration
                
            record.save()
            
            # Broadcast update
            async_to_sync(channel_layer.group_send)(
                f"dashboard_{record.session.id}",
                {
                    "type": "presence_update",
                    "student_id": record.student.id,
                    "status": "Left Early",
                    "last_seen_at": end_time.isoformat() if end_time else None,
                    "total_duration": record.total_duration
                }
            )
            
            self.stdout.write(
                self.style.SUCCESS(f'Marked {record.student.username} as Left Early for session {record.session.id}')
            )

        self.stdout.write(self.style.SUCCESS(f'Successfully updated {count} stale records.'))
