import { supabase } from './supabase';
import {
  Investor,
  InvestorInteraction,
  InvestorDocument,
  InvestorStage,
  InvestorRoundType,
  Expense,
  ExpenseStatus,
  PlaygroundStartup,
  PlaygroundWorkflow,
  PlaygroundEdge,
  StartupStage,
  WorkflowStatus,
  AgentTask,
  AgentActivityLog,
  AgentReport,
  AgentChatMessage
} from '../types';

const tableAvailabilityCache = new Map<string, boolean>();

/**
 * Checks once per session whether a normalized table is available in Postgres / PostgREST.
 * Falls back cleanly to `workspace_records` / `notes` if the SQL migration has not yet run.
 */
export async function isTableAvailable(tableName: string): Promise<boolean> {
  if (tableAvailabilityCache.has(tableName)) {
    return tableAvailabilityCache.get(tableName) as boolean;
  }

  try {
    const { error } = await supabase.from(tableName).select('id').limit(1);
    if (error) {
      const code = (error as { code?: string }).code || '';
      const msg = (error.message || '').toLowerCase();
      if (
        code === '42P01' ||
        code === 'PGRST205' ||
        msg.includes('could not find the table') ||
        msg.includes('does not exist')
      ) {
        tableAvailabilityCache.set(tableName, false);
        return false;
      }
    }
    tableAvailabilityCache.set(tableName, true);
    return true;
  } catch {
    tableAvailabilityCache.set(tableName, false);
    return false;
  }
}

function isMissingColumnError(error: any): boolean {
  const code = error?.code || '';
  const msg = (error?.message || '').toLowerCase();
  return code === '42703' || code === 'PGRST204' || msg.includes('column');
}

function isCheckConstraintError(error: any): boolean {
  const code = error?.code || '';
  const msg = (error?.message || '').toLowerCase();
  return code === '23514' || msg.includes('check constraint');
}

/**
 * Upserts into `workspace_records` while safely handling old vs. new check constraints.
 */
async function upsertWorkspaceRecord(id: string, preferredKind: string, fallbackKind: string | null, data: any): Promise<void> {
  const now = new Date().toISOString();
  const { error } = await supabase.from('workspace_records').upsert({
    id,
    kind: preferredKind,
    data,
    updated_at: now
  });

  if (error && fallbackKind && isCheckConstraintError(error)) {
    const { error: fbErr } = await supabase.from('workspace_records').upsert({
      id,
      kind: fallbackKind,
      data,
      updated_at: now
    });
    if (fbErr) console.warn(`Supabase workspace_records (${fallbackKind}) error:`, fbErr);
    return;
  }

  if (error) {
    console.warn(`Supabase workspace_records (${preferredKind}) error:`, error);
  }
}

// ============================================================================
// USERS SAFE MUTATIONS (handles optional `pin` column across migrations)
// ============================================================================
export async function upsertUserRecord(payload: Record<string, any>): Promise<void> {
  const { error } = await supabase.from('users').upsert(payload);
  if (error && isMissingColumnError(error) && 'pin' in payload) {
    const stripped = { ...payload };
    delete stripped.pin;
    const { error: retryErr } = await supabase.from('users').upsert(stripped);
    if (retryErr) console.warn('Supabase upsertUser retry error:', retryErr);
    return;
  }
  if (error) console.warn('Supabase upsertUser error:', error);
}

// ============================================================================
// CLIENTS (Normalized `clients` + `client_interactions` + `client_documents`)
// ============================================================================
export async function loadClientsFromDb(): Promise<Investor[] | null> {
  const hasClients = await isTableAvailable('clients');
  if (hasClients) {
    const [clientsRes, intRes, docRes] = await Promise.all([
      supabase.from('clients').select('*').order('created_at', { ascending: false }),
      supabase.from('client_interactions').select('*').order('created_at', { ascending: false }),
      supabase.from('client_documents').select('*').order('created_at', { ascending: false })
    ]);

    if (!clientsRes.error && clientsRes.data) {
      const interactionsByClient = new Map<string, InvestorInteraction[]>();
      (intRes.data || []).forEach((row: any) => {
        const list = interactionsByClient.get(row.client_id) || [];
        list.push({
          id: row.id,
          date: row.interaction_date,
          type: row.type || 'Video Call',
          summary: row.summary,
          authorId: row.author_id || 'u-1',
          timestamp: row.timestamp_label || row.created_at
        });
        interactionsByClient.set(row.client_id, list);
      });

      const docsByClient = new Map<string, InvestorDocument[]>();
      (docRes.data || []).forEach((row: any) => {
        const list = docsByClient.get(row.client_id) || [];
        list.push({
          id: row.id,
          name: row.name,
          url: row.url,
          type: row.file_type || 'link',
          version: Number(row.version) || 1,
          uploadedAt: row.uploaded_at,
          uploadedBy: row.uploaded_by || 'u-1'
        });
        docsByClient.set(row.client_id, list);
      });

      return clientsRes.data.map((c: any) => ({
        id: c.id,
        name: c.name,
        firm: c.company,
        email: c.email || '',
        phone: c.phone || undefined,
        website: c.website || undefined,
        avatarUrl: c.avatar_url || undefined,
        relationshipOwnerId: c.relationship_owner_id || 'u-1',
        stage: (c.stage || 'contacted') as InvestorStage,
        dealSize: Number(c.retainer_value) || 0,
        valuation: c.campaign_budget != null ? Number(c.campaign_budget) : undefined,
        roundType: (c.engagement_type || 'Monthly Retainer') as InvestorRoundType,
        targetCloseDate: c.target_close_date || undefined,
        lastInteractionDate: c.last_interaction_date || '',
        nextFollowUpDate: c.next_follow_up_date || undefined,
        notes: c.notes || '',
        remarks: c.remarks || '',
        interactions: interactionsByClient.get(c.id) || [],
        documents: docsByClient.get(c.id) || [],
        createdAt: c.created_at ? String(c.created_at).split('T')[0] : ''
      }));
    }
  }

  // Fallback: load from workspace_records ('client' or legacy 'investor')
  const { data: recRows, error } = await supabase
    .from('workspace_records')
    .select('*')
    .in('kind', ['client', 'investor']);

  if (error || !recRows) return null;
  return recRows.map((r: any) => r.data as Investor);
}

export async function saveClientToDb(client: Investor): Promise<void> {
  if (await isTableAvailable('clients')) {
    const now = new Date().toISOString();
    const { error } = await supabase.from('clients').upsert({
      id: client.id,
      name: client.name,
      company: client.firm,
      email: client.email || '',
      phone: client.phone || null,
      website: client.website || null,
      avatar_url: client.avatarUrl || null,
      relationship_owner_id: client.relationshipOwnerId || 'u-1',
      stage: client.stage,
      retainer_value: client.dealSize || 0,
      campaign_budget: client.valuation ?? null,
      engagement_type: client.roundType || 'Monthly Retainer',
      target_close_date: client.targetCloseDate || null,
      last_interaction_date: client.lastInteractionDate || null,
      next_follow_up_date: client.nextFollowUpDate || null,
      notes: client.notes || '',
      remarks: client.remarks || '',
      updated_at: now
    });
    if (error) console.warn('Supabase saveClient error:', error);

    if (client.interactions?.length) {
      await Promise.all(
        client.interactions.map(int =>
          supabase.from('client_interactions').upsert({
            id: int.id,
            client_id: client.id,
            interaction_date: int.date,
            type: int.type,
            summary: int.summary,
            author_id: int.authorId || 'u-1',
            timestamp_label: int.timestamp
          })
        )
      );
    }

    if (client.documents?.length) {
      await Promise.all(
        client.documents.map(doc =>
          supabase.from('client_documents').upsert({
            id: doc.id,
            client_id: client.id,
            name: doc.name,
            url: doc.url,
            file_type: doc.type,
            version: doc.version || 1,
            uploaded_by: doc.uploadedBy || 'u-1',
            uploaded_at: doc.uploadedAt
          })
        )
      );
    }
    return;
  }

  await upsertWorkspaceRecord(client.id, 'client', 'investor', client);
}

export async function deleteClientFromDb(clientId: string): Promise<void> {
  if (await isTableAvailable('clients')) {
    const { error } = await supabase.from('clients').delete().eq('id', clientId);
    if (error) console.warn('Supabase deleteClient error:', error);
    return;
  }
  const { error } = await supabase.from('workspace_records').delete().eq('id', clientId);
  if (error) console.warn('Supabase deleteClient fallback error:', error);
}

export async function deleteClientDocFromDb(docId: string): Promise<void> {
  if (await isTableAvailable('client_documents')) {
    const { error } = await supabase.from('client_documents').delete().eq('id', docId);
    if (error) console.warn('Supabase deleteClientDoc error:', error);
  }
}

// ============================================================================
// EXPENSES & EARNINGS (Normalized `expenses` table + fallback)
// ============================================================================
export async function loadExpensesFromDb(): Promise<Expense[] | null> {
  if (await isTableAvailable('expenses')) {
    const { data, error } = await supabase
      .from('expenses')
      .select('*')
      .order('created_at', { ascending: false });

    if (!error && data) {
      return data.map((row: any) => ({
        id: row.id,
        type: (row.entry_type || 'expense') as 'expense' | 'earning',
        amount: Number(row.amount) || 0,
        currency: row.currency || 'INR',
        category: row.category || 'Software',
        date: row.expense_date,
        paymentMethod: row.payment_method || 'Bank Wire',
        vendor: row.vendor || '',
        description: row.description || '',
        submittedBy: row.submitted_by || 'u-1',
        status: (row.status || 'approved') as ExpenseStatus,
        receiptUrl: row.receipt_url || undefined,
        receiptName: row.receipt_name || undefined,
        approverComment: row.approver_comment || undefined,
        approvedBy: row.approved_by || undefined,
        approvedAt: row.approved_at || undefined,
        createdAt: row.created_at ? String(row.created_at).replace('T', ' ').slice(0, 16) : ''
      }));
    }
  }

  const { data: recRows, error } = await supabase
    .from('workspace_records')
    .select('*')
    .eq('kind', 'expense');
  if (error || !recRows) return null;
  return recRows.map((r: any) => r.data as Expense);
}

export async function saveExpenseToDb(exp: Expense): Promise<void> {
  if (await isTableAvailable('expenses')) {
    const { error } = await supabase.from('expenses').upsert({
      id: exp.id,
      entry_type: exp.type || 'expense',
      amount: exp.amount,
      currency: exp.currency || 'INR',
      category: exp.category,
      expense_date: exp.date,
      payment_method: exp.paymentMethod,
      vendor: exp.vendor,
      description: exp.description,
      submitted_by: exp.submittedBy || 'u-1',
      status: exp.status,
      receipt_url: exp.receiptUrl || null,
      receipt_name: exp.receiptName || null,
      approver_comment: exp.approverComment || null,
      approved_by: exp.approvedBy || null,
      approved_at: exp.approvedAt || null,
      updated_at: new Date().toISOString()
    });
    if (error) console.warn('Supabase saveExpense error:', error);
    return;
  }

  await upsertWorkspaceRecord(exp.id, 'expense', null, exp);
}

export async function deleteExpenseFromDb(expenseId: string): Promise<void> {
  if (await isTableAvailable('expenses')) {
    const { error } = await supabase.from('expenses').delete().eq('id', expenseId);
    if (error) console.warn('Supabase deleteExpense error:', error);
    return;
  }
  const { error } = await supabase.from('workspace_records').delete().eq('id', expenseId);
  if (error) console.warn('Supabase deleteExpense fallback error:', error);
}

// ============================================================================
// PLAYGROUND (Normalized `playground_startups`, `playground_workflows`, `playground_edges`)
// ============================================================================
export interface PlaygroundSnapshot {
  startups: PlaygroundStartup[];
  workflows: PlaygroundWorkflow[];
  edges: PlaygroundEdge[];
}

export async function loadPlaygroundFromDb(): Promise<PlaygroundSnapshot | null> {
  const [hasS, hasW, hasE] = await Promise.all([
    isTableAvailable('playground_startups'),
    isTableAvailable('playground_workflows'),
    isTableAvailable('playground_edges')
  ]);

  if (hasS && hasW && hasE) {
    const [sRes, wRes, eRes] = await Promise.all([
      supabase.from('playground_startups').select('*').order('created_at', { ascending: true }),
      supabase.from('playground_workflows').select('*').order('created_at', { ascending: true }),
      supabase.from('playground_edges').select('*').order('created_at', { ascending: true })
    ]);

    if (!sRes.error && !wRes.error && !eRes.error) {
      return {
        startups: (sRes.data || []).map((s: any) => ({
          id: s.id,
          name: s.name,
          stage: (s.stage || 'Idea') as StartupStage,
          color: s.color || '#111111',
          x: Number(s.x) || 80,
          y: Number(s.y) || 80,
          createdAt: s.created_at || new Date().toISOString()
        })),
        workflows: (wRes.data || []).map((w: any) => ({
          id: w.id,
          name: w.name,
          status: (w.status || 'todo') as WorkflowStatus,
          x: Number(w.x) || 380,
          y: Number(w.y) || 100,
          startupId: w.startup_id || undefined,
          notes: w.notes || undefined,
          customText: w.custom_text || undefined,
          assignedUserIds: w.assigned_user_ids || [],
          tasks: w.tasks || []
        })),
        edges: (eRes.data || []).map((e: any) => ({
          id: e.id,
          from: e.source_id,
          to: e.target_id
        }))
      };
    }
  }

  // Fallback to legacy `notes` snapshot pre-migration
  const { data: cloudNote } = await supabase
    .from('notes')
    .select('*')
    .eq('type', 'uvl_playground_state')
    .maybeSingle();

  if (cloudNote?.content) {
    try {
      const parsed = JSON.parse(cloudNote.content);
      return {
        startups: Array.isArray(parsed.startups) ? parsed.startups : [],
        workflows: Array.isArray(parsed.workflows) ? parsed.workflows : [],
        edges: Array.isArray(parsed.edges) ? parsed.edges : []
      };
    } catch {
      return null;
    }
  }
  return null;
}

export async function savePlaygroundSnapshotToDb(
  startups: PlaygroundStartup[],
  workflows: PlaygroundWorkflow[],
  edges: PlaygroundEdge[],
  currentUserId: string
): Promise<void> {
  const [hasS, hasW, hasE] = await Promise.all([
    isTableAvailable('playground_startups'),
    isTableAvailable('playground_workflows'),
    isTableAvailable('playground_edges')
  ]);

  if (hasS && hasW && hasE) {
    const now = new Date().toISOString();

    if (startups.length > 0) {
      await supabase.from('playground_startups').upsert(
        startups.map(s => ({
          id: s.id,
          name: s.name,
          stage: s.stage,
          color: s.color,
          x: s.x,
          y: s.y,
          created_by: currentUserId || 'u-1',
          updated_at: now
        }))
      );
    }

    if (workflows.length > 0) {
      await supabase.from('playground_workflows').upsert(
        workflows.map(w => ({
          id: w.id,
          name: w.name,
          status: w.status,
          x: w.x,
          y: w.y,
          startup_id: w.startupId && startups.some(s => s.id === w.startupId) ? w.startupId : null,
          notes: w.notes || null,
          custom_text: w.customText || null,
          assigned_user_ids: w.assignedUserIds || [],
          tasks: w.tasks || [],
          updated_at: now
        }))
      );
    }

    if (edges.length > 0) {
      await supabase.from('playground_edges').upsert(
        edges.map(e => ({
          id: e.id,
          source_id: e.from,
          target_id: e.to
        }))
      );
    }

    // Reconcile deletions against normalized tables
    const { data: existingE } = await supabase.from('playground_edges').select('id');
    const keepEdgeIds = new Set(edges.map(e => e.id));
    const staleEdges = (existingE || []).map((r: any) => r.id).filter((id: string) => !keepEdgeIds.has(id));
    if (staleEdges.length > 0) {
      await supabase.from('playground_edges').delete().in('id', staleEdges);
    }

    const { data: existingW } = await supabase.from('playground_workflows').select('id');
    const keepWfIds = new Set(workflows.map(w => w.id));
    const staleWfs = (existingW || []).map((r: any) => r.id).filter((id: string) => !keepWfIds.has(id));
    if (staleWfs.length > 0) {
      await supabase.from('playground_workflows').delete().in('id', staleWfs);
    }

    const { data: existingS } = await supabase.from('playground_startups').select('id');
    const keepStartupIds = new Set(startups.map(s => s.id));
    const staleStartups = (existingS || []).map((r: any) => r.id).filter((id: string) => !keepStartupIds.has(id));
    if (staleStartups.length > 0) {
      await supabase.from('playground_startups').delete().in('id', staleStartups);
    }
    return;
  }

  // Legacy fallback: persist JSON snapshot into `notes`
  try {
    await supabase.from('notes').upsert({
      id: 'note_uvl_playground_state',
      title: 'uvl_playground_state',
      content: JSON.stringify({
        startups,
        workflows,
        edges,
        updatedAt: new Date().toISOString()
      }),
      author_id: currentUserId || 'u-1',
      type: 'uvl_playground_state',
      tags: ['uvl_playground_state'],
      is_pinned: false,
      updated_at: new Date().toISOString()
    });
  } catch (err) {
    console.warn('Cloud playground persistence fallback:', err);
  }
}

// ============================================================================
// DAAS AI (Tasks, Logs, Reports & Chat)
// ============================================================================
export async function loadAgentDataFromDb(): Promise<{
  agentTasks: AgentTask[] | null;
  agentLogs: AgentActivityLog[] | null;
  agentReports: AgentReport[] | null;
  agentChatMessages: AgentChatMessage[] | null;
}> {
  const [hasTasks, hasLogs, hasReports, hasChat] = await Promise.all([
    isTableAvailable('agent_tasks'),
    isTableAvailable('agent_logs'),
    isTableAvailable('agent_reports'),
    isTableAvailable('agent_chat_messages')
  ]);

  let agentTasks: AgentTask[] | null = null;
  let agentLogs: AgentActivityLog[] | null = null;
  let agentReports: AgentReport[] | null = null;
  let agentChatMessages: AgentChatMessage[] | null = null;

  if (hasTasks && hasLogs && hasReports && hasChat) {
    const [tRes, lRes, rRes, cRes] = await Promise.all([
      supabase.from('agent_tasks').select('*').order('created_at', { ascending: false }),
      supabase.from('agent_logs').select('*').order('created_at', { ascending: false }),
      supabase.from('agent_reports').select('*').order('created_at', { ascending: false }),
      supabase.from('agent_chat_messages').select('*').order('created_at', { ascending: true })
    ]);

    if (!tRes.error && tRes.data) {
      agentTasks = tRes.data.map((t: any) => ({
        id: t.id,
        prompt: t.prompt,
        status: t.status,
        createdAt: t.created_at ? String(t.created_at).replace('T', ' ').slice(0, 19) : '',
        completedAt: t.completed_at ? String(t.completed_at).replace('T', ' ').slice(0, 19) : undefined,
        sourceTaskId: t.source_task_id || undefined,
        plan: t.plan || [],
        resultSummary: t.result_summary || undefined
      }));
    }

    if (!lRes.error && lRes.data) {
      agentLogs = lRes.data.map((l: any) => ({
        id: l.id,
        timestamp: l.timestamp_label,
        actionType: l.action_type,
        targetEntity: l.target_entity,
        reasoning: l.reasoning,
        status: l.status,
        rollbackAvailable: l.rollback_available,
        rollbackData: l.rollback_data || undefined
      }));
    }

    if (!rRes.error && rRes.data) {
      agentReports = rRes.data.map((r: any) => ({
        id: r.id,
        type: r.type,
        title: r.title,
        period: r.period,
        generatedAt: r.generated_at,
        summary: r.summary,
        content: r.content,
        highlights: r.highlights || [],
        risks: r.risks || [],
        metrics: r.metrics || { tasksCompleted: 0, totalSpend: 0, activeLeads: 0, sentimentScore: 'Nominal' }
      }));
    }

    if (!cRes.error && cRes.data) {
      agentChatMessages = cRes.data.map((m: any) => ({
        id: m.id,
        sender: m.sender,
        text: m.text,
        timestamp: m.timestamp_label,
        executedActions: m.executed_actions || []
      }));
    }

    return { agentTasks, agentLogs, agentReports, agentChatMessages };
  }

  // Fallback to workspace_records for agent_* kinds
  const { data: recRows } = await supabase
    .from('workspace_records')
    .select('*')
    .in('kind', ['agent_task', 'agent_log', 'agent_report']);

  if (recRows) {
    agentTasks = recRows.filter((r: any) => r.kind === 'agent_task').map((r: any) => r.data as AgentTask);
    agentLogs = recRows.filter((r: any) => r.kind === 'agent_log').map((r: any) => r.data as AgentActivityLog);
    agentReports = recRows.filter((r: any) => r.kind === 'agent_report').map((r: any) => r.data as AgentReport);
  }

  return { agentTasks, agentLogs, agentReports, agentChatMessages };
}

export async function saveAgentTaskToDb(task: AgentTask, userId: string): Promise<void> {
  if (await isTableAvailable('agent_tasks')) {
    const { error } = await supabase.from('agent_tasks').upsert({
      id: task.id,
      prompt: task.prompt,
      status: task.status,
      source_task_id: task.sourceTaskId || null,
      plan: task.plan || [],
      result_summary: task.resultSummary || null,
      created_by: userId || 'u-1',
      completed_at: task.completedAt ? new Date().toISOString() : null
    });
    if (error) console.warn('Supabase saveAgentTask error:', error);
    return;
  }
  await upsertWorkspaceRecord(task.id, 'agent_task', null, task);
}

export async function saveAgentLogToDb(log: AgentActivityLog): Promise<void> {
  if (await isTableAvailable('agent_logs')) {
    const { error } = await supabase.from('agent_logs').upsert({
      id: log.id,
      timestamp_label: log.timestamp,
      action_type: log.actionType,
      target_entity: log.targetEntity,
      reasoning: log.reasoning,
      status: log.status,
      rollback_available: log.rollbackAvailable,
      rollback_data: log.rollbackData || null
    });
    if (error) console.warn('Supabase saveAgentLog error:', error);
    return;
  }
  await upsertWorkspaceRecord(log.id, 'agent_log', null, log);
}

export async function saveAgentReportToDb(report: AgentReport): Promise<void> {
  if (await isTableAvailable('agent_reports')) {
    const { error } = await supabase.from('agent_reports').upsert({
      id: report.id,
      type: report.type,
      title: report.title,
      period: report.period,
      generated_at: report.generatedAt,
      summary: report.summary,
      content: report.content,
      highlights: report.highlights || [],
      risks: report.risks || [],
      metrics: report.metrics || {}
    });
    if (error) console.warn('Supabase saveAgentReport error:', error);
    return;
  }
  await upsertWorkspaceRecord(report.id, 'agent_report', null, report);
}

export async function saveAgentChatMessageToDb(msg: AgentChatMessage, userId: string): Promise<void> {
  if (await isTableAvailable('agent_chat_messages')) {
    const { error } = await supabase.from('agent_chat_messages').upsert({
      id: msg.id,
      sender: msg.sender,
      text: msg.text,
      timestamp_label: msg.timestamp,
      executed_actions: msg.executedActions || [],
      user_id: userId || 'u-1'
    });
    if (error) console.warn('Supabase saveAgentChatMessage error:', error);
    return;
  }
}

// ============================================================================
// WORKSPACE CONFIG & CEO REVENUE TARGET (Normalized columns + notes fallback)
// ============================================================================
export async function loadRevenueTargetFromDb(): Promise<{
  revenueTarget?: number;
  revenueTargetLabel?: string;
  revenueTargetDetails?: string;
} | null> {
  try {
    const { data: cfg } = await supabase
      .from('workspace_config')
      .select('*')
      .eq('id', 'default')
      .maybeSingle();

    if (cfg && (cfg as any).revenue_target !== undefined) {
      return {
        revenueTarget: Number((cfg as any).revenue_target) || 0,
        revenueTargetLabel: (cfg as any).revenue_target_label || '',
        revenueTargetDetails: (cfg as any).revenue_target_details || ''
      };
    }

    const { data: noteRow } = await supabase
      .from('notes')
      .select('content')
      .eq('id', 'note_daas_revenue_target')
      .maybeSingle();

    if (noteRow?.content) {
      const parsed = JSON.parse(noteRow.content);
      return {
        revenueTarget: Number(parsed.revenueTarget) || 0,
        revenueTargetLabel: parsed.revenueTargetLabel || '',
        revenueTargetDetails: parsed.revenueTargetDetails || ''
      };
    }
  } catch {
    // ignore
  }
  return null;
}

export async function saveWorkspaceConfigToDb(config: {
  workspaceName: string;
  inviteCode: string;
  soundEnabled: boolean;
  dashboardWidgets: string[];
  revenueTarget?: number;
  revenueTargetLabel?: string;
  revenueTargetDetails?: string;
}, userId: string = 'u-1'): Promise<void> {
  const now = new Date().toISOString();
  const basePayload: Record<string, any> = {
    id: 'default',
    name: config.workspaceName,
    invite_code: config.inviteCode,
    sound_enabled: config.soundEnabled,
    widget_order: config.dashboardWidgets,
    updated_at: now
  };

  if (config.revenueTarget !== undefined) basePayload.revenue_target = config.revenueTarget;
  if (config.revenueTargetLabel !== undefined) basePayload.revenue_target_label = config.revenueTargetLabel;
  if (config.revenueTargetDetails !== undefined) basePayload.revenue_target_details = config.revenueTargetDetails;

  const { error } = await supabase.from('workspace_config').upsert(basePayload);
  if (error && isMissingColumnError(error)) {
    // Pre-migration fallback: save base columns to workspace_config and revenue target to system note
    await supabase.from('workspace_config').upsert({
      id: 'default',
      name: config.workspaceName,
      invite_code: config.inviteCode,
      sound_enabled: config.soundEnabled,
      widget_order: config.dashboardWidgets,
      updated_at: now
    });

    await supabase.from('notes').upsert({
      id: 'note_daas_revenue_target',
      title: 'daas_revenue_target',
      content: JSON.stringify({
        revenueTarget: config.revenueTarget || 0,
        revenueTargetLabel: config.revenueTargetLabel || '',
        revenueTargetDetails: config.revenueTargetDetails || '',
        updatedAt: now
      }),
      author_id: userId || 'u-1',
      type: 'uvl_revenue_target',
      tags: ['uvl_revenue_target'],
      is_pinned: false,
      updated_at: now
    });
  } else if (error) {
    console.warn('Supabase saveWorkspaceConfig error:', error);
  }
}
