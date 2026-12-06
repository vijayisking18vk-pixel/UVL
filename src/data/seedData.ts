import { User, Project, Task, CalendarEvent, Meeting, Note, FileItem, ChatChannel, ChatMessage, Checkin, WorkspaceConfig } from '../types';

export const initialUsers: User[] = [
  {
    id: 'u-1',
    name: 'Vijayrajkumar',
    handle: '@vijayrajkumar',
    role: 'Chief Executive Officer',
    avatarUrl: '/avatars/vijayrajkumar.png',
    avatarEmblem: 'crosshair',
    avatarBg: '#111111',
    avatarStitch: '#ff86be',
    callsign: 'CEO',
    pin: '1001',
    status: 'active',
    statusMessage: '',
    lastActive: 'Just now'
  }
];

export const initialProjects: Project[] = [];

export const initialTasks: Task[] = [];

export const initialCalendarEvents: CalendarEvent[] = [];

export const initialMeetings: Meeting[] = [];

export const initialNotes: Note[] = [];

export const initialFiles: FileItem[] = [];

export const initialChannels: ChatChannel[] = [
  {
    id: 'ch-general',
    name: 'general',
    description: 'DaaS.media HQ executive operations and distribution channel',
    isPrivate: false,
    isDm: false
  },
  {
    id: 'ch-agent-reports',
    name: 'agent-reports',
    description: 'DaaS AI execution logs, campaign audits, and periodic reports',
    isPrivate: false,
    isDm: false
  }
];

export const initialMessages: ChatMessage[] = [];

export const initialCheckins: Checkin[] = [];

export const initialWorkspaceConfig: WorkspaceConfig = {
  workspaceName: 'DaaS.media HQ',
  inviteCode: 'DAAS-HQ-2026',
  secretKey: 'daas_hq_sec_7741a2b9c8d0e3f4',
  restrictedMode: true,
  soundEnabled: true,
  pixelFontActive: false,
  dashboardWidgets: ['tasks', 'calendar', 'notes', 'mentions', 'pulse'],
  revenueTarget: 0,
  revenueTargetLabel: '',
  revenueTargetDetails: ''
};

export const initialExpenses: import('../types').Expense[] = [];

export const initialInvestors: import('../types').Investor[] = [];

export const initialHackathons: import('../types').HackathonEvent[] = [];

export const initialAgentLogs: import('../types').AgentActivityLog[] = [];

export const initialAgentReports: import('../types').AgentReport[] = [];

export const initialAgentConfig: import('../types').AgentConfig = {
  name: 'DaaS AI',
  callsign: 'DAAS-AI',
  autonomousMode: true,
  requireApprovalForSensitive: false,
  announcementsChannelId: 'ch-agent-reports',
  activeModel: 'gemini-2.5-flash'
};

export const initialAgentChatMessages: import('../types').AgentChatMessage[] = [
  {
    id: 'msg-agent-init',
    sender: 'assistant',
    text: `Hello **Vijayrajkumar**, I'm **DaaS AI**, the autonomous execution engine for **DaaS.media HQ**.

I operate with **full direct authority** across your distribution workspace — zero approval bottlenecks.

Give me any directive and I will execute it directly:
- **Tasks**: *"Create a task to audit Meta & Google ad creatives with urgent priority"*
- **Calendar**: *"Schedule campaign review tomorrow at 3 PM"*
- **Money Tracker**: *"Record expense of ₹15,000 for Meta ad spend"* or *"Log earning of ₹2,50,000 from campaign retainer"*
- **Notes & Wiki**: *"Write a briefing note on Chennai distribution launch"*
- **Intelligence**: *"What is our treasury balance and sprint status?"*

How can I help drive your distribution goals right now?`,
    timestamp: 'Online'
  }
];
