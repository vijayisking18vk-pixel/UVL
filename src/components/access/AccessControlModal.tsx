import React, { useState } from 'react';
import { useWorkspace } from '../../context/WorkspaceContext';
import { PatchAvatar } from '../common/PatchAvatar';
import { sound } from '../../utils/sound';
import {
  ShieldCheck,
  Lock,
  Copy,
  Check,
  Download,
  Upload,
  RefreshCw,
  X
} from 'lucide-react';

export const AccessControlModal: React.FC = () => {
  const {
    accessModalOpen,
    setAccessModalOpen,
    workspaceConfig,
    users,
    exportWorkspaceData,
    importWorkspaceData,
    resetWorkspaceData
  } = useWorkspace();

  const [copiedKey, setCopiedKey] = useState(false);
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [importStatus, setImportStatus] = useState<string | null>(null);

  if (!accessModalOpen) return null;

  const handleCopyKey = () => {
    sound.click();
    navigator.clipboard.writeText(workspaceConfig.secretKey);
    setCopiedKey(true);
    setTimeout(() => setCopiedKey(false), 2000);
  };

  const handleCopyInvite = () => {
    sound.click();
    navigator.clipboard.writeText(`https://hq.daas.media/join?code=${workspaceConfig.inviteCode}`);
    setCopiedInvite(true);
    setTimeout(() => setCopiedInvite(false), 2000);
  };

  const handleFileImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      const content = event.target?.result as string;
      const success = importWorkspaceData(content);
      if (success) {
        setImportStatus('✓ Workspace state restored successfully!');
      } else {
        setImportStatus('✗ Failed to parse backup file.');
      }
      setTimeout(() => setImportStatus(null), 3500);
    };
    reader.readAsText(file);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-md flex items-center justify-center p-4 animate-in fade-in duration-200">
      <div className="bg-white border border-[#1d1c1924] shadow-2xl rounded-3xl max-w-2xl w-full p-6 sm:p-8 space-y-6 max-h-[90vh] overflow-y-auto font-sans text-[#111111]">
        {/* Modal Header */}
        <div className="flex items-center justify-between pb-4 border-b border-[#1d1c1924]">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-[#111111] border border-[#111111] flex items-center justify-center text-[#ff86be]">
              <ShieldCheck size={20} />
            </div>
            <div>
              <h3 className="text-xl font-serif font-medium tracking-tight text-[#111111]">
                DaaS.media HQ Vault & Access Control.
              </h3>
              <p className="text-xs text-[#686861] mt-0.5">
                Dedicated client workspace • Vijayrajkumar exclusive
              </p>
            </div>
          </div>
          <button
            onClick={() => setAccessModalOpen(false)}
            className="text-[#686861] hover:text-[#111111] p-1.5 rounded-full hover:bg-[#f2f1ed] transition-colors cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        <div className="space-y-6">
          {/* PRIVATE ENVIRONMENT BANNER */}
          <div className="p-4 rounded-2xl bg-[#f2f1ed] border border-[#1d1c1924] space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[#111111] font-mono font-semibold text-xs uppercase tracking-wider flex items-center gap-1.5">
                <Lock size={13} className="text-[#a02965]" /> Client Enclave Protocol
              </span>
              <span className="text-[10px] text-[#ff86be] px-2.5 py-0.5 bg-[#111111] rounded-full uppercase font-mono font-semibold">
                Single Client
              </span>
            </div>
            <p className="text-[#686861] text-xs leading-relaxed">
              This DaaS.media HQ instance is dedicated exclusively to Vijayrajkumar as client. Public self-registration is disabled.
            </p>
          </div>

          {/* ACCESS LINK & SECRET KEY */}
          <div className="space-y-4">
            <div>
              <label className="block text-[#686861] text-[11px] font-mono font-medium uppercase tracking-wider mb-1.5">
                Workspace Portal Access Code
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  readOnly
                  value={`https://hq.daas.media/join?code=${workspaceConfig.inviteCode}`}
                  className="flex-1 bg-[#f5f3ef] border border-[#1d1c1924] rounded-xl px-3.5 py-2.5 text-xs text-[#111111] font-mono font-medium"
                />
                <button
                  onClick={handleCopyInvite}
                  className="px-4 py-2.5 bg-[#111111] hover:bg-[#262626] text-[#f5f3ef] rounded-full text-xs font-medium flex items-center gap-1.5 transition-all shadow-xs cursor-pointer"
                >
                  {copiedInvite ? <Check size={13} className="text-[#ff86be]" /> : <Copy size={13} className="text-[#ff86be]" />}
                  <span>{copiedInvite ? 'Copied' : 'Copy Link'}</span>
                </button>
              </div>
            </div>

            <div>
              <label className="block text-[#686861] text-[11px] font-mono font-medium uppercase tracking-wider mb-1.5">
                Workspace Root Recovery Key
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="password"
                  readOnly
                  value={workspaceConfig.secretKey}
                  className="flex-1 bg-[#f5f3ef] border border-[#1d1c1924] rounded-xl px-3.5 py-2.5 text-xs text-[#111111] tracking-widest"
                />
                <button
                  onClick={handleCopyKey}
                  className="px-4 py-2.5 border border-[#1d1c1924] hover:bg-[#f2f1ed] text-[#111111] rounded-full text-xs font-medium flex items-center gap-1.5 transition-all cursor-pointer"
                >
                  {copiedKey ? <Check size={13} /> : <Copy size={13} />}
                  <span>{copiedKey ? 'Copied' : 'Copy Key'}</span>
                </button>
              </div>
            </div>
          </div>

          {/* CLIENT ROSTER TABLE */}
          <div>
            <div className="flex items-center justify-between pb-2 border-b border-[#1d1c1924] mb-3 text-[11px] font-mono font-medium text-[#686861] uppercase tracking-wider">
              <span>Verified Client Account ({users.length})</span>
              <span>Status</span>
            </div>

            <div className="space-y-2 max-h-[220px] overflow-y-auto pr-1">
              {users.map(u => (
                <div
                  key={u.id}
                  className="p-3.5 rounded-2xl border border-[#1d1c1924] bg-[#f5f3ef] flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3">
                    <PatchAvatar user={u} size="sm" />
                    <div>
                      <span className="font-semibold text-sm text-[#111111] block leading-snug">{u.name}</span>
                      <span className="text-xs font-mono text-[#686861]">{u.role} · /{u.callsign}</span>
                    </div>
                  </div>

                  <span className="text-[10px] px-2.5 py-0.5 rounded-full bg-[#111111] text-[#ff86be] font-mono font-semibold uppercase tracking-wider">
                    {u.status}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* BACKUP EXPORT & RESTORE */}
          <div className="pt-4 border-t border-[#1d1c1924] space-y-3">
            <span className="block text-[11px] text-[#686861] font-mono font-medium uppercase tracking-wider">
              Workspace Backup & Clean Reset
            </span>
            <div className="flex items-center gap-3 flex-wrap">
              <button
                onClick={exportWorkspaceData}
                className="px-4 py-2 border border-[#1d1c1924] hover:bg-[#f2f1ed] text-[#111111] rounded-full flex items-center gap-2 text-xs font-medium transition-all cursor-pointer"
              >
                <Download size={13} />
                <span>Export JSON Snapshot</span>
              </button>

              <label className="px-4 py-2 border border-[#1d1c1924] hover:bg-[#f2f1ed] text-[#111111] rounded-full flex items-center gap-2 text-xs font-medium transition-all cursor-pointer">
                <Upload size={13} />
                <span>Restore Snapshot</span>
                <input
                  type="file"
                  accept=".json"
                  onChange={handleFileImport}
                  className="hidden"
                />
              </label>

              <button
                onClick={resetWorkspaceData}
                className="px-4 py-2 border border-red-200 hover:bg-red-50 text-red-600 rounded-full flex items-center gap-2 text-xs font-medium transition-all cursor-pointer"
              >
                <RefreshCw size={13} />
                <span>Reset Workspace</span>
              </button>
            </div>

            {importStatus && (
              <p className="text-xs mt-1 text-[#686861]">{importStatus}</p>
            )}
          </div>
        </div>

        <div className="pt-4 border-t border-[#1d1c1924] flex justify-end">
          <button
            onClick={() => setAccessModalOpen(false)}
            className="px-6 py-2.5 bg-[#ff86be] hover:bg-[#ffafd3] text-[#111111] rounded-full text-xs font-semibold transition-all shadow-xs cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
