import React, { useEffect } from 'react';
import { WorkspaceProvider, useWorkspace } from './context/WorkspaceContext';
import { LoginPortal } from './components/auth/LoginPortal';
import { Header } from './components/layout/Header';
import { DashboardView } from './components/dashboard/DashboardView';
import { TasksView } from './components/tasks/TasksView';
import { CalendarView } from './components/calendar/CalendarView';
import { NotesView } from './components/notes/NotesView';
import { FilesView } from './components/files/FilesView';
import { ChatView } from './components/chat/ChatView';
import { CheckinsView } from './components/checkins/CheckinsView';
import { ExpenseView } from './components/expenses/ExpenseView';
import { InvestorView } from './components/investors/InvestorView';
import { AgentView } from './components/agent/AgentView';
import { PlaygroundView } from './components/playground/PlaygroundView';
import { DocumentPublicViewer } from './components/documents/DocumentPublicViewer';
import { CampaignClickRedirect } from './components/campaigns/CampaignClickRedirect';
import { QuickCaptureModal } from './components/common/QuickCaptureModal';
import { CommandPalette } from './components/common/CommandPalette';
import { AccessControlModal } from './components/access/AccessControlModal';
import { DaasFourPointStar } from './components/common/BrandPatchBadge';

const AppContent: React.FC = () => {
  const {
    isAuthenticated,
    activeTab,
    setQuickCaptureOpen,
    setCommandPaletteOpen
  } = useWorkspace();

  // Public routing inspection: /d/:token (Documents) and /c/:slug (Campaigns)
  const pathname = window.location.pathname;
  const search = new URLSearchParams(window.location.search);
  const hash = window.location.hash;

  let docToken: string | null = null;
  if (pathname.startsWith('/d/')) {
    docToken = pathname.replace('/d/', '').split('/')[0];
  } else if (search.has('docToken')) {
    docToken = search.get('docToken');
  } else if (hash.startsWith('#/d/')) {
    docToken = hash.replace('#/d/', '').split('/')[0];
  }

  if (docToken) {
    return <DocumentPublicViewer token={docToken} />;
  }

  let campaignSlug: string | null = null;
  if (pathname.startsWith('/r/')) {
    campaignSlug = pathname.replace('/r/', '').split('/')[0].split('?')[0];
  } else if (pathname.startsWith('/c/')) {
    campaignSlug = pathname.replace('/c/', '').split('/')[0].split('?')[0];
  } else if (search.has('r')) {
    campaignSlug = search.get('r');
  } else if (search.has('cSlug')) {
    campaignSlug = search.get('cSlug');
  } else if (search.has('c')) {
    campaignSlug = search.get('c');
  } else if (hash.startsWith('#/r/')) {
    campaignSlug = hash.replace('#/r/', '').split('/')[0].split('?')[0];
  } else if (hash.startsWith('#/c/')) {
    campaignSlug = hash.replace('#/c/', '').split('/')[0].split('?')[0];
  } else if (hash.includes('?c=') || hash.includes('&c=')) {
    const splitIndex = hash.includes('?c=') ? hash.indexOf('?c=') + 1 : hash.indexOf('&c=') + 1;
    const hashParams = new URLSearchParams(hash.substring(splitIndex));
    if (hashParams.has('c')) {
      campaignSlug = hashParams.get('c');
    }
  }

  if (campaignSlug) {
    return <CampaignClickRedirect slug={campaignSlug} incomingQuery={window.location.search} />;
  }

  // Keyboard shortcut listener for fast operations
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Cmd/Ctrl + K => Command Palette
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandPaletteOpen(true);
      }
      // Cmd/Ctrl + Shift + N => Quick Capture Brain Dump
      if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === 'n') {
        e.preventDefault();
        setQuickCaptureOpen(true);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [setCommandPaletteOpen, setQuickCaptureOpen]);

  if (!isAuthenticated) {
    return <LoginPortal />;
  }

  const renderActiveModule = () => {
    switch (activeTab) {
      case 'dashboard':
        return <DashboardView />;
      case 'clients':
      case 'investors':
        return <InvestorView />;
      case 'playground':
        return <PlaygroundView />;
      case 'tasks':
        return <TasksView />;
      case 'calendar':
        return <CalendarView />;
      case 'notes':
        return <NotesView />;
      case 'files':
        return <FilesView />;
      case 'chat':
        return <ChatView />;
      case 'pulse':
      case 'checkins':
        return <CheckinsView />;
      case 'expenses':
        return <ExpenseView />;
      case 'agent':
        return <AgentView />;
      default:
        return <DashboardView />;
    }
  };

  return (
    <div className="min-h-screen bg-[#f5f3ef] text-[#111111] flex flex-col selection:bg-[#ff86be] selection:text-[#111111]">
      {/* Top DaaS.media HQ Press + Paper Header */}
      <Header />

      {/* Quiet Editorial Status Pill Strip */}
      <div className="bg-[#f2f1ed] border-b border-[#1d1c1924] py-2 px-4 select-none">
        <div className="max-w-[1200px] mx-auto flex items-center justify-between text-[11px] font-mono text-[#686861]">
          <div className="flex items-center gap-2">
            <DaasFourPointStar size={11} className="text-[#ff86be]" />
            <span className="font-semibold text-[#111111]">DaaS.media HQ</span>
            <span className="text-[#1d1c1924]">•</span>
            <span>Distribution by Design</span>
          </div>
          <div className="hidden md:flex items-center gap-4 font-medium">
            <span className="text-[#111111]">Client: Vijayrajkumar</span>
            <span className="text-[#1d1c1924]">•</span>
            <span>Digital, Physical & Connected</span>
          </div>
          <div className="flex items-center gap-2 text-[11px] text-[#111111] font-medium">
            <span className="w-1.5 h-1.5 rounded-full bg-[#ff86be] inline-block" />
            <span>Active</span>
          </div>
        </div>
      </div>

      {/* Main Editorial Content Viewport */}
      <main className={`flex-1 w-full mx-auto editorial-reveal ${
        activeTab === 'playground'
          ? 'max-w-[1600px] px-3 sm:px-6 py-6 pb-28 md:pb-12'
          : 'max-w-[1200px] px-4 sm:px-8 py-8 sm:py-12 pb-28 md:pb-12'
      }`}>
        {renderActiveModule()}
      </main>

      {/* Global Command Center Modals */}
      <QuickCaptureModal />
      <CommandPalette />
      <AccessControlModal />

      {/* DaaS.media Press-Rule Footer */}
      <footer className="border-t border-[#1d1c1924] bg-[#111111] text-[#b0b0aa] py-6 px-4 text-xs">
        <div className="max-w-[1200px] mx-auto flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <DaasFourPointStar size={12} className="text-[#ff86be]" />
            <span className="daas-wordmark font-bold text-[#f5f3ef]">
              daas<span className="text-[#ff86be] font-medium">.media</span> HQ
            </span>
            <span className="text-white/25">•</span>
            <span className="font-mono text-[11px] uppercase tracking-wider text-[#b0b0aa]">
              Built for distribution • Client: Vijayrajkumar
            </span>
          </div>

          <div className="flex items-center gap-4 text-[#b0b0aa]">
            <span>Shortcuts: <kbd className="border border-white/20 rounded-md px-1.5 py-0.5 bg-white/10 text-[#f5f3ef] font-mono text-[10px]">⌘K / Ctrl+K</kbd> Search</span>
            <span><kbd className="border border-white/20 rounded-md px-1.5 py-0.5 bg-white/10 text-[#f5f3ef] font-mono text-[10px]">⌘⇧N</kbd> Capture</span>
          </div>
        </div>
      </footer>
    </div>
  );
};

export default function App() {
  return (
    <WorkspaceProvider>
      <AppContent />
    </WorkspaceProvider>
  );
}
