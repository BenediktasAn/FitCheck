import psycopg

from .config import Settings

RETAINED_TABLES = {
    "mood_entries": "created_at",
    "sensor_events": "occurred_at",
    "presence_events": "occurred_at",
    "activity_logs": "created_at",
    "chat_messages": "created_at",
    "work_sessions": "started_at",
    "weekly_reports": "created_at",
}


def purge_expired(settings: Settings) -> dict[str, int]:
    deleted: dict[str, int] = {}
    with psycopg.connect(settings.psycopg_url) as conn:
        with conn.cursor() as cur:
            for table, column in RETAINED_TABLES.items():
                cur.execute(
                    f'DELETE FROM "{table}" WHERE "{column}" < now() - make_interval(days => %s)',
                    (settings.retention_days,),
                )
                deleted[table] = cur.rowcount
        conn.commit()
    return deleted
