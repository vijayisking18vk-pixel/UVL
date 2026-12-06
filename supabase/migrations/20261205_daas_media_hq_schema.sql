-- ==============================================================================
-- DAAS.MEDIA HQ — NORMALIZED POSTGRESQL DATABASE SCHEMA MIGRATION
-- Aligned with active modules:
--   Overview, Clients, Playground, Calendar, Tasks, Notes & Wiki,
--   Files, Chat, Money Tracker, DaaS AI, Pulse & Check-in
-- Drops obsolete tables/records (meetings, hackathons) & upgrades core schemas.
-- ==============================================================================

-- 1. DROP OBSOLETE TABLES & LEGACY CONSTRAINTS
ALTER TABLE IF EXISTS public.calendar_events DROP COLUMN IF EXISTS meeting_id;
DROP TABLE IF EXISTS public.meetings CASCADE;

-- Clean up any legacy hackathon records and migrate 'investor' -> 'client' if present
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'workspace_records') THEN
    DELETE FROM public.workspace_records WHERE kind = 'hackathon';
    ALTER TABLE public.workspace_records DROP CONSTRAINT IF EXISTS workspace_records_kind_check;
    UPDATE public.workspace_records SET kind = 'client' WHERE kind = 'investor';
    ALTER TABLE public.workspace_records
      ADD CONSTRAINT workspace_records_kind_check
      CHECK (kind IN (
        'client', 'investor', 'expense',
        'agent_task', 'agent_log', 'agent_report', 'agent_chat',
        'playground_startup', 'playground_workflow', 'playground_edge'
      ));
  END IF;
END $$;

-- 2. UPGRADE CORE EXISTING TABLES & DEFAULTS
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS pin TEXT DEFAULT '1001';

ALTER TABLE public.workspace_config ALTER COLUMN name SET DEFAULT 'DaaS.media HQ';
ALTER TABLE public.workspace_config ADD COLUMN IF NOT EXISTS revenue_target NUMERIC(14, 2) NOT NULL DEFAULT 0;
ALTER TABLE public.workspace_config ADD COLUMN IF NOT EXISTS revenue_target_label TEXT DEFAULT '';
ALTER TABLE public.workspace_config ADD COLUMN IF NOT EXISTS revenue_target_details TEXT DEFAULT '';

ALTER TABLE public.calendar_events ADD COLUMN IF NOT EXISTS attendee_ids TEXT[] NOT NULL DEFAULT '{}';

ALTER TABLE public.chat_channels ADD COLUMN IF NOT EXISTS type TEXT NOT NULL DEFAULT 'public';
ALTER TABLE public.chat_channels ADD COLUMN IF NOT EXISTS members TEXT[] NOT NULL DEFAULT '{}';
ALTER TABLE public.chat_channels ADD COLUMN IF NOT EXISTS pinned_message_ids TEXT[] NOT NULL DEFAULT '{}';

-- Ensure Chief Executive Officer Vijayrajkumar & DaaS.media HQ defaults are accurate
INSERT INTO public.users (id, name, handle, role, avatar_url, avatar_emblem, avatar_bg, avatar_stitch, callsign, pin, status, status_message)
VALUES ('u-1', 'Vijayrajkumar', '@vijayrajkumar', 'Chief Executive Officer', '/avatars/vijayrajkumar.png', 'crosshair', '#111111', '#ff86be', 'CEO', '1001', 'active', '')
ON CONFLICT (id) DO UPDATE SET
  name = EXCLUDED.name,
  handle = EXCLUDED.handle,
  role = EXCLUDED.role,
  avatar_bg = EXCLUDED.avatar_bg,
  avatar_stitch = EXCLUDED.avatar_stitch,
  callsign = EXCLUDED.callsign,
  pin = EXCLUDED.pin;

INSERT INTO public.workspace_config (id, name, invite_code, sound_enabled, widget_order)
VALUES ('default', 'DaaS.media HQ', 'DAAS-HQ-2026', TRUE, ARRAY['tasks', 'calendar', 'notes', 'mentions', 'pulse'])
ON CONFLICT (id) DO UPDATE SET
  name = EXCLUDED.name,
  invite_code = EXCLUDED.invite_code;

-- 3. CLIENTS CRM & PIPELINE (Replaces Legacy Investor Concept)
CREATE TABLE IF NOT EXISTS public.clients (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  company TEXT NOT NULL,
  email TEXT DEFAULT '',
  phone TEXT,
  website TEXT,
  avatar_url TEXT,
  relationship_owner_id TEXT REFERENCES public.users(id) ON DELETE SET NULL,
  stage TEXT NOT NULL DEFAULT 'contacted',
  retainer_value NUMERIC(14, 2) NOT NULL DEFAULT 0,
  campaign_budget NUMERIC(14, 2),
  engagement_type TEXT NOT NULL DEFAULT 'Monthly Retainer',
  target_close_date TEXT,
  last_interaction_date TEXT,
  next_follow_up_date TEXT,
  notes TEXT NOT NULL DEFAULT '',
  remarks TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_clients_stage ON public.clients(stage);
CREATE INDEX IF NOT EXISTS idx_clients_owner ON public.clients(relationship_owner_id);

CREATE TABLE IF NOT EXISTS public.client_interactions (
  id TEXT PRIMARY KEY,
  client_id TEXT NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  interaction_date TEXT NOT NULL,
  type TEXT NOT NULL DEFAULT 'Video Call',
  summary TEXT NOT NULL,
  author_id TEXT REFERENCES public.users(id) ON DELETE SET NULL,
  timestamp_label TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_client_interactions_client ON public.client_interactions(client_id);

CREATE TABLE IF NOT EXISTS public.client_documents (
  id TEXT PRIMARY KEY,
  client_id TEXT NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  url TEXT NOT NULL,
  file_type TEXT NOT NULL DEFAULT 'link',
  version INTEGER NOT NULL DEFAULT 1,
  uploaded_by TEXT REFERENCES public.users(id) ON DELETE SET NULL,
  uploaded_at TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_client_documents_client ON public.client_documents(client_id);

-- 4. MONEY TRACKER (EXPENSES & CLIENT EARNINGS LEDGER)
CREATE TABLE IF NOT EXISTS public.expenses (
  id TEXT PRIMARY KEY,
  entry_type TEXT NOT NULL DEFAULT 'expense' CHECK (entry_type IN ('expense', 'earning')),
  amount NUMERIC(14, 2) NOT NULL DEFAULT 0,
  currency TEXT NOT NULL DEFAULT 'INR',
  category TEXT NOT NULL DEFAULT 'Software',
  expense_date TEXT NOT NULL,
  payment_method TEXT NOT NULL DEFAULT 'Bank Wire',
  vendor TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  client_id TEXT REFERENCES public.clients(id) ON DELETE SET NULL,
  project_id TEXT REFERENCES public.projects(id) ON DELETE SET NULL,
  submitted_by TEXT REFERENCES public.users(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'approved',
  receipt_url TEXT,
  receipt_name TEXT,
  approver_comment TEXT,
  approved_by TEXT REFERENCES public.users(id) ON DELETE SET NULL,
  approved_at TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_expenses_type ON public.expenses(entry_type);
CREATE INDEX IF NOT EXISTS idx_expenses_date ON public.expenses(expense_date DESC);
CREATE INDEX IF NOT EXISTS idx_expenses_client ON public.expenses(client_id);

-- 5. PLAYGROUND FLOW ENGINE (STARTUPS, WORKFLOWS, EDGES)
CREATE TABLE IF NOT EXISTS public.playground_startups (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  stage TEXT NOT NULL DEFAULT 'Idea',
  color TEXT NOT NULL DEFAULT '#111111',
  x DOUBLE PRECISION NOT NULL DEFAULT 80,
  y DOUBLE PRECISION NOT NULL DEFAULT 80,
  client_id TEXT REFERENCES public.clients(id) ON DELETE SET NULL,
  created_by TEXT REFERENCES public.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.playground_workflows (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'todo' CHECK (status IN ('todo', 'doing', 'done')),
  x DOUBLE PRECISION NOT NULL DEFAULT 380,
  y DOUBLE PRECISION NOT NULL DEFAULT 100,
  startup_id TEXT REFERENCES public.playground_startups(id) ON DELETE SET NULL,
  notes TEXT,
  custom_text TEXT,
  assigned_user_ids TEXT[] NOT NULL DEFAULT '{}',
  tasks JSONB NOT NULL DEFAULT '[]'::JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_playground_workflows_startup ON public.playground_workflows(startup_id);
CREATE INDEX IF NOT EXISTS idx_playground_workflows_status ON public.playground_workflows(status);

CREATE TABLE IF NOT EXISTS public.playground_edges (
  id TEXT PRIMARY KEY,
  source_id TEXT NOT NULL,
  target_id TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 6. DAAS AI EXECUTION, AUDIT LOGS, REPORTS & CHAT
CREATE TABLE IF NOT EXISTS public.agent_tasks (
  id TEXT PRIMARY KEY,
  prompt TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'completed',
  source_task_id TEXT REFERENCES public.tasks(id) ON DELETE SET NULL,
  plan JSONB NOT NULL DEFAULT '[]'::JSONB,
  result_summary TEXT,
  created_by TEXT REFERENCES public.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS public.agent_logs (
  id TEXT PRIMARY KEY,
  timestamp_label TEXT NOT NULL,
  action_type TEXT NOT NULL,
  target_entity TEXT NOT NULL,
  reasoning TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'success',
  rollback_available BOOLEAN NOT NULL DEFAULT TRUE,
  rollback_data JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.agent_reports (
  id TEXT PRIMARY KEY,
  type TEXT NOT NULL DEFAULT 'daily',
  title TEXT NOT NULL,
  period TEXT NOT NULL,
  generated_at TEXT NOT NULL,
  summary TEXT NOT NULL,
  content TEXT NOT NULL,
  highlights TEXT[] NOT NULL DEFAULT '{}',
  risks TEXT[] NOT NULL DEFAULT '{}',
  metrics JSONB NOT NULL DEFAULT '{}'::JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.agent_chat_messages (
  id TEXT PRIMARY KEY,
  sender TEXT NOT NULL CHECK (sender IN ('user', 'assistant')),
  text TEXT NOT NULL,
  timestamp_label TEXT NOT NULL,
  executed_actions JSONB NOT NULL DEFAULT '[]'::JSONB,
  user_id TEXT REFERENCES public.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. DATA API GRANTS, ROW LEVEL SECURITY (RLS) & REALTIME
DO $$
DECLARE
  tbl TEXT;
  daas_tables TEXT[] := ARRAY[
    'clients',
    'client_interactions',
    'client_documents',
    'expenses',
    'playground_startups',
    'playground_workflows',
    'playground_edges',
    'agent_tasks',
    'agent_logs',
    'agent_reports',
    'agent_chat_messages'
  ];
BEGIN
  FOREACH tbl IN ARRAY daas_tables LOOP
    EXECUTE format('GRANT ALL ON TABLE public.%I TO anon, authenticated, service_role', tbl);
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tbl);
    EXECUTE format('DROP POLICY IF EXISTS "Workspace access on %I" ON public.%I', tbl, tbl);
    EXECUTE format('CREATE POLICY "Workspace access on %I" ON public.%I FOR ALL TO anon, authenticated USING (true) WITH CHECK (true)', tbl, tbl);
    BEGIN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', tbl);
    EXCEPTION WHEN duplicate_object THEN
      NULL;
    END;
  END LOOP;
END $$;
