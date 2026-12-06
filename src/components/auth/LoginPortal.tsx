import React, { useState } from 'react';
import { useWorkspace } from '../../context/WorkspaceContext';
import { BrandPatchBadge, DaasFourPointStar } from '../common/BrandPatchBadge';
import { PatchAvatar } from '../common/PatchAvatar';
import { User } from '../../types';
import { sound } from '../../utils/sound';
import {
  KeyRound,
  ShieldCheck,
  AlertTriangle,
  ArrowRight,
  ChevronRight,
  User as UserIcon
} from 'lucide-react';

export const LoginPortal: React.FC = () => {
  const { users, login, loginError, clearLoginError } = useWorkspace();
  const [selectedUser, setSelectedUser] = useState<User | null>(users[0] || null);
  const [pin, setPin] = useState('');
  const [customIdentifier, setCustomIdentifier] = useState('');
  const [showCredentialsReference, setShowCredentialsReference] = useState(true);
  const [loginMode, setLoginMode] = useState<'roster' | 'manual'>('roster');

  const handleSelectUser = (user: User) => {
    sound.click();
    clearLoginError();
    setSelectedUser(user);
    setPin('');
  };

  const handlePinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (loginMode === 'roster') {
      if (!selectedUser) return;
      login(selectedUser.id, pin);
    } else {
      if (!customIdentifier.trim()) return;
      login(customIdentifier.trim(), pin);
    }
  };

  const handleKeypadPress = (digit: string) => {
    sound.click();
    if (pin.length < 6) {
      setPin(prev => prev + digit);
    }
  };

  const handleKeypadBackspace = () => {
    sound.click();
    setPin(prev => prev.slice(0, -1));
  };

  return (
    <div className="min-h-screen bg-[#f5f3ef] text-[#111111] flex flex-col justify-between selection:bg-[#ff86be] selection:text-[#111111]">
      {/* DaaS.media Press Top Bar (#111111 ink + #ff86be accents) */}
      <div className="bg-[#111111] text-[#f5f3ef] border-b border-white/20 px-6 sm:px-10 lg:px-14 py-5">
        <div className="max-w-[1200px] w-full mx-auto flex items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <BrandPatchBadge size="lg" variant="press" />
            <div className="hidden sm:flex flex-col border-l border-white/20 pl-4 py-1">
              <span className="text-[11px] font-mono uppercase tracking-wider text-[#b0b0aa]">
                DaaS.media HQ
              </span>
              <span className="text-xs font-semibold text-[#f5f3ef] tracking-tight">
                Executive Gateway • Distribution by Design
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 border border-white/20 bg-white/8 px-3.5 py-1.5 rounded-full text-xs font-mono font-medium text-[#f5f3ef]">
            <span className="w-2 h-2 rounded-full bg-[#ff86be] animate-pulse" />
            <span>CEO • Vijayrajkumar</span>
          </div>
        </div>
      </div>

      {/* Main Auth Section on Warm Paper Canvas */}
      <div className="max-w-[1200px] w-full mx-auto px-4 sm:px-10 lg:px-14 py-8 sm:py-10 lg:py-14 flex-1 flex flex-col justify-center">
        <div className="mb-8 lg:mb-10">
          <div className="flex items-center gap-2 mb-3">
            <DaasFourPointStar size={12} className="text-[#ff86be]" />
            <span className="text-xs font-mono font-medium text-[#a02965] uppercase tracking-wider">
              DaaS.media HQ • Chief Executive Access
            </span>
          </div>
          <h1 className="font-serif text-3xl sm:text-5xl font-normal text-[#111111] tracking-tight leading-[1.08]">
            Brands built to reach.
          </h1>
          <p className="text-[#686861] text-sm sm:text-base max-w-xl mt-3 leading-relaxed">
            Distribution by design, digital and physical. Sign in with your dedicated security PIN to open the DaaS.media HQ Chief Executive workspace.
          </p>

          {/* Login Mode Switcher */}
          <div className="inline-flex p-1 bg-[#f2f1ed] border border-[#1d1c1924] rounded-full mt-6 text-xs font-medium">
            <button
              onClick={() => { sound.click(); setLoginMode('roster'); clearLoginError(); }}
              className={`px-4 py-1.5 rounded-full transition-all cursor-pointer ${
                loginMode === 'roster'
                  ? 'bg-[#111111] text-[#f5f3ef] shadow-xs font-semibold'
                  : 'text-[#686861] hover:text-[#111111]'
              }`}
            >
              Executive Account Card
            </button>
            <button
              onClick={() => { sound.click(); setLoginMode('manual'); clearLoginError(); }}
              className={`px-4 py-1.5 rounded-full transition-all cursor-pointer ${
                loginMode === 'manual'
                  ? 'bg-[#111111] text-[#f5f3ef] shadow-xs font-semibold'
                  : 'text-[#686861] hover:text-[#111111]'
              }`}
            >
              Enter Handle / Callsign
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Left Column: Account Selection OR Manual Form */}
          {loginMode === 'roster' ? (
            <div className="lg:col-span-7 border border-[#1d1c1924] bg-white rounded-3xl overflow-hidden shadow-xs">
              <div className="flex items-center justify-between p-4 border-b border-[#1d1c1924] bg-[#f2f1ed] text-xs text-[#686861] font-medium">
                <span className="font-mono font-semibold text-[#111111] uppercase tracking-wider">
                  Authorized Executive Account ({users.length})
                </span>
                <span>Select &amp; Enter PIN</span>
              </div>

              <div className="divide-y divide-[#1d1c1924]">
                {users.map((user, idx) => {
                  const isSelected = selectedUser?.id === user.id;
                  return (
                    <div
                      key={user.id}
                      onClick={() => handleSelectUser(user)}
                      className={`p-5 sm:p-6 transition-all cursor-pointer flex items-center justify-between gap-4 ${
                        isSelected
                          ? 'bg-[#f5f3ef]'
                          : 'bg-white hover:bg-[#f5f3ef]/60'
                      }`}
                    >
                      <div className="flex items-center gap-4">
                        <div className="relative shrink-0">
                          <PatchAvatar user={user} size="lg" />
                          <div className={`absolute -top-1 -left-1 text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded-full border ${
                            isSelected ? 'bg-[#111111] text-[#ff86be] border-[#111111]' : 'bg-[#f2f1ed] text-[#686861] border-[#1d1c1924]'
                          }`}>
                            0{idx + 1}
                          </div>
                        </div>

                        <div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <h3 className="text-base sm:text-lg font-semibold text-[#111111]">
                              {user.name}
                            </h3>
                            <span className="text-[10px] font-semibold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-[#111111] text-[#ff86be] font-mono">
                              {user.callsign}
                            </span>
                          </div>
                          <span className="text-xs font-medium text-[#a02965] block mt-0.5">
                            {user.role} · DaaS.media HQ
                          </span>
                          <span className="text-[11px] text-[#686861] block font-mono mt-0.5">
                            {user.handle}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <div className={`w-9 h-9 rounded-full flex items-center justify-center transition-all ${
                          isSelected ? 'bg-[#111111] text-[#ff86be]' : 'bg-[#f2f1ed] text-[#686861]'
                        }`}>
                          <ChevronRight size={16} />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="lg:col-span-7 border border-[#1d1c1924] bg-white rounded-3xl p-6 sm:p-8 space-y-6 shadow-xs">
              <div>
                <h3 className="font-serif text-2xl font-normal text-[#111111]">
                  Direct Executive Sign In.
                </h3>
                <p className="text-xs text-[#686861] mt-1">
                  Type your handle (<span className="font-mono text-[#111111]">@vijayrajkumar</span>) or callsign (<span className="font-mono text-[#111111]">CEO</span>) and security PIN.
                </p>
              </div>

              <div>
                <label className="block text-xs font-mono font-semibold text-[#686861] uppercase tracking-wider mb-2">
                  Handle, Callsign, or Email
                </label>
                <div className="relative">
                  <input
                    type="text"
                    value={customIdentifier}
                    onChange={(e) => {
                      clearLoginError();
                      setCustomIdentifier(e.target.value);
                    }}
                    placeholder="e.g. @vijayrajkumar or CEO"
                    className="w-full bg-[#f5f3ef] border border-[#1d1c1924] focus:border-[#111111] rounded-2xl text-[#111111] px-4 py-3 pl-10 text-sm focus:outline-none focus:bg-white transition-all shadow-2xs"
                  />
                  <UserIcon size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#686861]" />
                </div>
              </div>
            </div>
          )}

          {/* Right Column: Security PIN Entry & Authorization Panel */}
          <div className="lg:col-span-5 border border-[#1d1c1924] p-6 sm:p-8 bg-[#f2f1ed] text-[#111111] rounded-3xl space-y-6 shadow-xs">
            <div className="flex items-center justify-between pb-4 border-b border-[#1d1c1924]">
              <div>
                <span className="text-[11px] font-mono font-semibold text-[#686861] uppercase tracking-wider block">
                  {loginMode === 'roster' ? 'Signing in as' : 'Security Verification'}
                </span>
                <h2 className="font-serif text-2xl text-[#111111] font-normal mt-1">
                  {loginMode === 'roster' ? (selectedUser?.name || 'Select Account') : (customIdentifier || 'Executive')}
                </h2>
                {loginMode === 'roster' && selectedUser && (
                  <div className="flex flex-col gap-0.5 mt-1">
                    <span className="text-xs font-medium text-[#a02965]">
                      {selectedUser.role}
                    </span>
                    <span className="text-xs text-[#686861] font-mono">
                      {selectedUser.handle} · /{selectedUser.callsign}
                    </span>
                  </div>
                )}
              </div>

              {loginMode === 'roster' && selectedUser && (
                <div className="w-14 h-14 shrink-0 rounded-full border border-[#1d1c1924] overflow-hidden bg-white shadow-xs">
                  {selectedUser.avatarUrl ? (
                    <img
                      src={selectedUser.avatarUrl}
                      alt={selectedUser.name}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-xs font-bold font-mono text-[#111111]">
                      {selectedUser.callsign.slice(0, 2)}
                    </div>
                  )}
                </div>
              )}
            </div>

            {loginError && (
              <div className="p-3.5 border border-red-200 bg-red-50 rounded-2xl text-red-700 text-xs flex items-center gap-2">
                <AlertTriangle size={14} className="shrink-0" />
                <span>{loginError}</span>
              </div>
            )}

            <form onSubmit={handlePinSubmit} className="space-y-5">
              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="text-xs font-mono font-medium text-[#686861] uppercase tracking-wider">
                    Enter Security PIN
                  </label>
                  <span className="text-[11px] text-[#686861] font-mono bg-white px-2.5 py-0.5 rounded-full border border-[#1d1c1924]">
                    CEO Entry
                  </span>
                </div>

                <div className="relative">
                  <input
                    type="password"
                    maxLength={6}
                    value={pin}
                    onChange={(e) => {
                      clearLoginError();
                      setPin(e.target.value);
                    }}
                    placeholder="••••"
                    className="w-full bg-white border border-[#1d1c1924] focus:border-[#111111] rounded-2xl text-[#111111] px-4 py-3 text-center text-xl tracking-[0.5em] focus:outline-none transition-all font-mono shadow-xs"
                    autoFocus
                  />
                  <KeyRound size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#686861]" />
                </div>
              </div>

              {/* Minimal Keypad */}
              <div className="grid grid-cols-3 gap-2 pt-1">
                {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
                  <button
                    key={digit}
                    type="button"
                    onClick={() => handleKeypadPress(digit)}
                    className="py-3 bg-white hover:bg-[#f5f3ef] hover:border-[#ff86be] active:scale-95 border border-[#1d1c1924] rounded-xl text-sm font-semibold font-mono text-[#111111] transition-all cursor-pointer shadow-2xs"
                  >
                    {digit}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setPin('')}
                  className="py-3 bg-white hover:bg-[#f5f3ef] active:scale-95 border border-[#1d1c1924] rounded-xl text-xs font-semibold text-[#686861] transition-all cursor-pointer shadow-2xs"
                >
                  Clear
                </button>
                <button
                  type="button"
                  onClick={() => handleKeypadPress('0')}
                  className="py-3 bg-white hover:bg-[#f5f3ef] hover:border-[#ff86be] active:scale-95 border border-[#1d1c1924] rounded-xl text-sm font-semibold font-mono text-[#111111] transition-all cursor-pointer shadow-2xs"
                >
                  0
                </button>
                <button
                  type="button"
                  onClick={handleKeypadBackspace}
                  className="py-3 bg-white hover:bg-[#f5f3ef] active:scale-95 border border-[#1d1c1924] rounded-xl text-xs font-semibold text-[#686861] transition-all cursor-pointer shadow-2xs"
                >
                  ⌫
                </button>
              </div>

              <button
                type="submit"
                disabled={!pin || (loginMode === 'manual' && !customIdentifier.trim())}
                className="w-full py-3.5 bg-[#111111] hover:bg-[#262626] disabled:opacity-30 text-[#f5f3ef] rounded-full text-xs font-semibold flex items-center justify-center gap-2 transition-all shadow-sm cursor-pointer"
              >
                <span>Authorize & Enter DaaS.media HQ</span>
                <ArrowRight size={14} className="text-[#ff86be]" />
              </button>
            </form>
          </div>
        </div>

        {/* Account Directory Card */}
        <div className="mt-10 border border-[#1d1c1924] bg-[#f2f1ed] rounded-3xl p-6 sm:p-8 space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-[#1d1c1924]">
            <div className="flex items-center gap-2">
              <ShieldCheck size={16} className="text-[#a02965]" />
              <h3 className="text-xs font-mono font-semibold text-[#111111] uppercase tracking-wider">
                DaaS.media HQ Executive Directory
              </h3>
            </div>
            <button
              onClick={() => setShowCredentialsReference(!showCredentialsReference)}
              className="text-xs text-[#686861] hover:text-[#111111] font-medium cursor-pointer"
            >
              {showCredentialsReference ? 'Hide Directory' : 'Show Directory'}
            </button>
          </div>

          {showCredentialsReference && (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead>
                  <tr className="border-b border-[#1d1c1924] text-[11px] font-mono font-semibold text-[#686861] uppercase tracking-wider">
                    <th className="py-2 pr-4">Account</th>
                    <th className="py-2 px-4">Access Role</th>
                    <th className="py-2 px-4">Callsign</th>
                    <th className="py-2 px-4">Handle</th>
                    <th className="py-2 pl-4 text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1d1c1924]">
                  {users.map((u) => (
                    <tr
                      key={u.id}
                      onClick={() => {
                        handleSelectUser(u);
                        setLoginMode('roster');
                      }}
                      className="hover:bg-white/60 cursor-pointer transition-colors"
                    >
                      <td className="py-2.5 pr-4 font-semibold text-[#111111] flex items-center gap-2">
                        <PatchAvatar user={u} size="sm" />
                        <span>{u.name}</span>
                      </td>
                      <td className="py-2.5 px-4 font-medium text-[#a02965]">{u.role}</td>
                      <td className="py-2.5 px-4 text-[#686861] font-mono">/{u.callsign}</td>
                      <td className="py-2.5 px-4 text-[#686861] font-mono">{u.handle}</td>
                      <td className="py-2.5 pl-4 text-right font-medium">
                        <span className="bg-[#111111] text-[#ff86be] px-2.5 py-1 rounded-full text-[11px] font-mono">
                          Authorized
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Footer */}
      <footer className="border-t border-white/15 bg-[#111111] text-[#b0b0aa] px-6 sm:px-10 lg:px-14 py-5">
        <div className="max-w-[1200px] w-full mx-auto flex flex-col sm:flex-row items-center justify-between text-xs gap-2">
          <span>© 2026 DaaS.media HQ. All rights reserved.</span>
          <span className="font-mono text-[11px] uppercase tracking-wider">
            BUILT FOR DISTRIBUTION • CHENNAI & ACROSS INDIA
          </span>
        </div>
      </footer>
    </div>
  );
};
