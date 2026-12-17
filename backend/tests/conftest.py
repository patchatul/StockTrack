import os

# Test settings (no real database or Supabase needed for these tests).
os.environ.setdefault("SUPABASE_URL", "https://example-project.supabase.co")
os.environ.setdefault("SUPABASE_PUBLISHABLE_KEY", "sb_publishable_test")
os.environ.setdefault("DATABASE_URL", "postgresql://postgres:postgres@localhost:5432/postgres")
