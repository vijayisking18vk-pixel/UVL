import React, { useState } from 'react';
import { useWorkspace } from '../../context/WorkspaceContext';
import { BrandPatchBadge, DaasFourPointStar } from '../common/BrandPatchBadge';
import { PatchAvatar } from '../common/PatchAvatar';
import {
  LayoutDashboard,
  Calendar,
  CheckSquare,
  FileText,
  FolderArchive,
  MessageSquare,
  Activity,
  Search,
  Volume2,
  VolumeX,
  ShieldCheck,
  ChevronDown,
  Plus,
  LogOut,
  Grid,
  X,
  IndianRupee,
  Briefcase,
  Bot,
  Workflow
} from 'lucide-react';
import { sound } from '../../utils/sound';

export const Header: React.FC = () => {
  const {
    activeTab,
    setActiveTab,
    currentUser,
    logout,
    workspaceConfig,
    toggleSound,
    setQuickCaptureOpen,
    setCommandPaletteOpen,
    setAccessModalOpen,
    isCheckedIn,
    formattedSessionTime,
    checkIn,
    checkOut,
    userTimeTelemetry
  } = useWorkspace();

  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const navItems = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'clients', label: 'Clients', icon: Briefcase },
    { id: 'playground', label: 'Playground', icon: Workflow },
    { id: 'calendar', label: 'Calendar', icon: Calendar },
    { id: 'tasks', label: 'Tasks', icon: CheckSquare },
    { id: 'notes', label: 'Notes & Wiki', icon: FileText },
    { id: 'files', label: 'Files', icon: FolderArchive },
    { id: 'chat', label: 'Chat', icon: MessageSquare },
    { id: 'expenses', label: 'Money Tracker', icon: IndianRupee },
    { id: 'agent', label: 'DaaS AI', icon: Bot },
    { id: 'pulse', label: 'Pulse & Check-in', icon: Activity },
  ];

  const mobilePrimaryItems = [
    { id: 'dashboard', label: 'Overview', icon: LayoutDashboard },
    { id: 'clients', label: 'Clients', icon: Briefcase },
    { id: 'tasks', label: 'Tasks', icon: CheckSquare },
    { id: 'playground', label: 'Playground', icon: Workflow },
    { id: 'agent', label: 'DaaS AI', icon: Bot },
  ];

  const isPrimaryActive = mobilePrimaryItems.some(i => i.id === activeTab);

  return (
    <>
      <header className="sticky top-0 z-40 transition-all">
        {/* Top DaaS.media Press Header Bar (#111111 ink + #ff86be accent + #ffffff30 hairline rule) */}
        <div className="bg-[#111111] text-[#f5f3ef] border-b border-white/20">
          <div className="max-w-[1200px] mx-auto px-4 sm:px-8 py-3 flex items-center justify-between gap-4">
            {/* Left DaaS.media HQ Wordmark */}
            <div className="flex items-center gap-3 sm:gap-4">
              <BrandPatchBadge size="sm" variant="press" />
              <div className="hidden lg:flex items-center gap-2 border-l border-white/20 pl-3 py-0.5 text-[11px] font-mono text-[#c7c7c2]">
                <span className="text-[#f5f3ef] uppercase tracking-wider">Distribution by design</span>
                <span className="text-white/30">•</span>
                <span className="text-[#ff86be]">Executive HQ</span>
              </div>
            </div>

            {/* Live Availability & Work Shift Timer Pill */}
            <div className="flex items-center gap-1.5 bg-white/8 border border-white/20 rounded-full p-1 pl-2.5 sm:pl-3">
              <div className="flex items-center gap-2">
                <span className={`w-2 h-2 rounded-full ${isCheckedIn ? 'bg-[#ff86be] animate-pulse' : 'bg-[#737373]'}`} />
                <div className="flex flex-col text-left">
                  <div className="flex items-center gap-1.5">
                    <span className="font-mono text-xs font-semibold text-[#f5f3ef] leading-none">
                      {isCheckedIn ? formattedSessionTime : 'Available'}
                    </span>
                    {isCheckedIn && (
                      <span className="text-[9px] text-[#111111] font-mono font-bold px-1.5 py-0.5 rounded-full bg-[#ff86be] hidden sm:inline leading-none">
                        LIVE
                      </span>
                    )}
                  </div>
                  <span className="text-[9px] text-[#b0b0aa] font-mono leading-none mt-0.5 hidden md:inline">
                    Today: <span className="font-medium text-[#f5f3ef]">{userTimeTelemetry.today.formatted}</span>
                  </span>
                </div>
              </div>

              {isCheckedIn ? (
                <button
                  onClick={() => {
                    sound.click();
                    checkOut();
                  }}
                  className="px-2.5 py-1 rounded-full bg-red-600 hover:bg-red-500 text-white text-[11px] font-medium transition-all flex items-center gap-1 cursor-pointer"
                  title="Stop shift timer & log check-in"
                >
                  <span className="w-1.5 h-1.5 rounded-xs bg-white" />
                  <span>Check Out</span>
                </button>
              ) : (
                <button
                  onClick={() => {
                    sound.patchStamp();
                    checkIn();
                  }}
                  className="px-2.5 py-1 rounded-full bg-[#ff86be] hover:bg-[#ffafd3] text-[#111111] text-[11px] font-semibold transition-all flex items-center gap-1 cursor-pointer"
                  title="Start shift timer"
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-[#111111]" />
                  <span>Check In</span>
                </button>
              )}
            </div>

            {/* Global Search & Quick Actions */}
            <div className="flex items-center gap-2 sm:gap-2.5">
              {/* Quick Search Ctrl+K */}
              <button
                onClick={() => {
                  sound.click();
                  setCommandPaletteOpen(true);
                }}
                className="flex items-center gap-2 px-3 py-1.5 rounded-full border border-white/25 bg-white/8 hover:border-[#ff86be] text-[#f5f3ef] text-xs font-medium transition-all cursor-pointer"
                title="Search workspace (⌘K / Ctrl+K)"
              >
                <Search size={13} className="text-[#ff86be]" />
                <span className="hidden sm:inline">Search</span>
                <span className="hidden md:inline font-mono text-[10px] text-[#c7c7c2] bg-white/10 px-1.5 py-0.5 rounded-full">⌘K</span>
              </button>

              {/* Quick Capture Button (DaaS.media Pink Primary CTA) */}
              <button
                onClick={() => {
                  sound.click();
                  setQuickCaptureOpen(true);
                }}
                className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[#ff86be] hover:bg-[#ffafd3] text-[#111111] text-xs font-semibold transition-all cursor-pointer"
                title="Quick Capture (⌘⇧N)"
              >
                <Plus size={13} strokeWidth={2.5} />
                <span className="hidden sm:inline">Capture</span>
              </button>

              {/* Sound FX Toggle */}
              <button
                onClick={toggleSound}
                className={`hidden sm:flex p-2 rounded-full border text-xs transition-all cursor-pointer ${
                  workspaceConfig.soundEnabled
                    ? 'border-white/25 bg-white/8 text-[#f5f3ef] hover:border-[#ff86be]'
                    : 'border-white/15 text-[#b0b0aa] hover:text-white'
                }`}
                title={workspaceConfig.soundEnabled ? 'Mute Audio FX' : 'Enable Audio FX'}
              >
                {workspaceConfig.soundEnabled ? <Volume2 size={14} /> : <VolumeX size={14} />}
              </button>

              {/* Access Settings */}
              <button
                onClick={() => {
                  sound.click();
                  setAccessModalOpen(true);
                }}
                className="hidden lg:flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-white/25 bg-white/8 hover:border-[#ff86be] text-[#f5f3ef] text-xs font-medium transition-all cursor-pointer"
                title="DaaS.media HQ Settings & Backup"
              >
                <ShieldCheck size={13} className="text-[#ff86be]" />
                <span className="font-mono text-[11px] uppercase tracking-wider">HQ Vault</span>
              </button>

              {/* Account Selector Dropdown */}
              <div className="relative">
                <button
                  onClick={() => {
                    sound.click();
                    setUserMenuOpen(!userMenuOpen);
                  }}
                  className="flex items-center gap-2 p-1 pl-1.5 pr-2.5 rounded-full border border-white/25 bg-white/8 hover:border-[#ff86be] transition-all cursor-pointer"
                >
                  <PatchAvatar user={currentUser} size="sm" showStatus />
                  <div className="hidden sm:flex flex-col text-left">
                    <span className="text-xs font-semibold text-[#f5f3ef] leading-tight">
                      {currentUser.name}
                    </span>
                    <span className="font-mono text-[9px] text-[#ff86be]">
                      {currentUser.callsign} · {currentUser.role}
                    </span>
                  </div>
                  <ChevronDown size={12} className="text-[#c7c7c2] ml-0.5" />
                </button>

                {userMenuOpen && (
                  <div
                    className="absolute right-0 mt-2 w-64 bg-white border border-[#1d1c1924] rounded-2xl p-3 z-50 shadow-xl text-[#111111]"
                    onMouseLeave={() => setUserMenuOpen(false)}
                  >
                    <div className="pb-3 border-b border-[#1d1c1924] mb-2 px-1">
                      <span className="text-[10px] font-mono font-semibold text-[#686861] uppercase tracking-wider flex items-center gap-1.5">
                        <DaasFourPointStar size={10} className="text-[#ff86be]" />
                        Chief Executive Officer
                      </span>
                      <div className="flex items-center gap-2.5 mt-2">
                        <PatchAvatar user={currentUser} size="sm" showStatus />
                        <div className="truncate">
                          <span className="font-semibold text-xs text-[#111111] block truncate">{currentUser.name}</span>
                          <span className="text-[11px] text-[#a02965] font-medium block truncate">{currentUser.role}</span>
                          <span className="text-[10px] text-[#686861] font-mono">{currentUser.handle} · /{currentUser.callsign}</span>
                        </div>
                      </div>
                    </div>

                    <div className="mt-2 flex flex-col gap-1 text-xs">
                      <button
                        onClick={() => {
                          setAccessModalOpen(true);
                          setUserMenuOpen(false);
                        }}
                        className="w-full text-left p-2 rounded-xl text-[#111111] hover:bg-[#f2f1ed] flex items-center gap-2 font-medium cursor-pointer"
                      >
                        <ShieldCheck size={13} className="text-[#a02965]" />
                        <span>HQ Settings & Backup</span>
                      </button>
                      <button
                        onClick={() => {
                          logout();
                          setUserMenuOpen(false);
                        }}
                        className="w-full text-left p-2 rounded-xl text-red-600 hover:bg-red-50 flex items-center gap-2 border-t border-[#1d1c1924] mt-1 pt-2 font-medium cursor-pointer"
                      >
                        <LogOut size={13} />
                        <span>Sign Out</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Mobile Menu Button */}
              <button
                onClick={() => {
                  sound.click();
                  setMobileMenuOpen(true);
                }}
                className="md:hidden p-2 rounded-full border border-white/25 bg-white/8 hover:border-[#ff86be] text-[#f5f3ef] transition-all cursor-pointer"
                title="Open Navigation Menu"
              >
                <Grid size={16} />
              </button>
            </div>
          </div>
        </div>

        {/* Desktop Warm Paper Module Navigation Bar */}
        <div className="hidden md:block bg-[#f2f1ed]/95 backdrop-blur-md border-b border-[#1d1c1924] overflow-x-auto no-scrollbar py-2 px-4">
          <div className="max-w-[1200px] mx-auto flex items-center gap-1.5 text-xs">
            {navItems.map((item) => {
              const isActive = activeTab === item.id;
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  onClick={() => {
                    sound.click();
                    setActiveTab(item.id);
                  }}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs transition-all cursor-pointer whitespace-nowrap ${
                    isActive
                      ? 'bg-[#111111] text-[#f5f3ef] font-semibold shadow-xs border border-[#111111]'
                      : 'text-[#686861] hover:text-[#111111] hover:bg-[#e7e4dc] font-medium'
                  }`}
                >
                  <Icon size={13} className={isActive ? 'text-[#ff86be]' : 'text-[#686861]'} />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </header>

      {/* MOBILE BOTTOM NAVIGATION BAR */}
      <nav className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-[#111111]/95 backdrop-blur-md border-t border-white/15 px-2 py-1 flex items-center justify-around pb-safe text-[#f5f3ef]">
        {mobilePrimaryItems.map(item => {
          const isActive = activeTab === item.id;
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              onClick={() => {
                sound.click();
                setActiveTab(item.id);
              }}
              className={`flex flex-col items-center justify-center p-2 min-w-[56px] min-h-[44px] transition-all rounded-xl ${
                isActive ? 'text-[#ff86be] font-semibold' : 'text-[#b0b0aa] hover:text-white'
              }`}
            >
              <Icon size={19} className={isActive ? 'text-[#ff86be]' : 'text-[#b0b0aa]'} />
              <span className={`text-[10px] mt-0.5 tracking-tight ${isActive ? 'text-[#ff86be] font-semibold' : 'text-[#b0b0aa]'}`}>
                {item.label}
              </span>
            </button>
          );
        })}

        {/* More Modules Drawer Trigger */}
        <button
          onClick={() => {
            sound.click();
            setMobileMenuOpen(true);
          }}
          className={`flex flex-col items-center justify-center p-2 min-w-[56px] min-h-[44px] transition-all rounded-xl ${
            !isPrimaryActive ? 'text-[#ff86be] font-semibold' : 'text-[#b0b0aa] hover:text-white'
          }`}
        >
          <Grid size={19} className={!isPrimaryActive ? 'text-[#ff86be]' : 'text-[#b0b0aa]'} />
          <span className={`text-[10px] mt-0.5 tracking-tight ${!isPrimaryActive ? 'text-[#ff86be] font-semibold' : 'text-[#b0b0aa]'}`}>
            More
          </span>
        </button>
      </nav>

      {/* MOBILE FULL-SCREEN MODULES DRAWER */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 bg-[#f5f3ef]/98 backdrop-blur-lg flex flex-col p-6 md:hidden overflow-y-auto text-[#111111]">
          <div className="flex items-center justify-between pb-4 border-b border-[#1d1c1924]">
            <BrandPatchBadge size="sm" variant="paper" />
            <button
              onClick={() => {
                sound.click();
                setMobileMenuOpen(false);
              }}
              className="p-2 rounded-full border border-[#1d1c1924] bg-[#f2f1ed] text-[#111111] hover:bg-[#e7e4dc]"
            >
              <X size={18} />
            </button>
          </div>

          <div className="my-5 p-4 rounded-2xl border border-[#1d1c1924] bg-white flex items-center justify-between">
            <div className="flex items-center gap-3">
              <PatchAvatar user={currentUser} size="sm" showStatus />
              <div>
                <span className="text-sm font-semibold text-[#111111] block">{currentUser.name}</span>
                <span className="font-mono text-[11px] text-[#a02965]">/{currentUser.callsign} · {currentUser.role}</span>
              </div>
            </div>
            <button
              onClick={() => {
                setAccessModalOpen(true);
                setMobileMenuOpen(false);
              }}
              className="px-3 py-1.5 rounded-full border border-[#1d1c1924] bg-[#f5f3ef] text-xs text-[#111111] font-medium"
            >
              Vault
            </button>
          </div>

          <div className="space-y-3 flex-1">
            <span className="text-xs font-mono uppercase tracking-wider font-medium text-[#686861] block">
              DaaS.media HQ Modules
            </span>
            <div className="grid grid-cols-2 gap-2.5">
              {navItems.map(item => {
                const isActive = activeTab === item.id;
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    onClick={() => {
                      sound.click();
                      setActiveTab(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`flex items-center gap-2.5 p-3.5 rounded-2xl text-left border transition-all ${
                      isActive
                        ? 'border-[#111111] bg-[#111111] text-[#f5f3ef] font-semibold shadow-sm'
                        : 'border-[#1d1c1924] bg-white text-[#111111] hover:bg-[#f2f1ed]'
                    }`}
                  >
                    <Icon size={17} className={isActive ? 'text-[#ff86be]' : 'text-[#686861]'} />
                    <span className="text-xs font-medium">{item.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="pt-6 mt-6 border-t border-[#1d1c1924] space-y-2.5">
            <div className="flex items-center justify-between gap-2.5">
              <button
                onClick={toggleSound}
                className="flex-1 flex items-center justify-center gap-2 p-2.5 rounded-xl border border-[#1d1c1924] bg-white text-xs text-[#111111] font-medium"
              >
                {workspaceConfig.soundEnabled ? <Volume2 size={14} /> : <VolumeX size={14} />}
                <span>Sound: {workspaceConfig.soundEnabled ? 'ON' : 'OFF'}</span>
              </button>

              <button
                onClick={() => {
                  setAccessModalOpen(true);
                  setMobileMenuOpen(false);
                }}
                className="flex-1 flex items-center justify-center gap-2 p-2.5 rounded-xl border border-[#1d1c1924] bg-white text-xs text-[#111111] font-medium"
              >
                <ShieldCheck size={14} />
                <span>HQ Vault</span>
              </button>
            </div>

            <button
              onClick={() => {
                logout();
                setMobileMenuOpen(false);
              }}
              className="w-full flex items-center justify-center gap-2 p-2.5 rounded-xl border border-[#1d1c1924] bg-white text-xs text-red-600 font-medium"
            >
              <LogOut size={14} />
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      )}
    </>
  );
};
