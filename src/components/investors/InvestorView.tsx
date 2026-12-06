import React, { useState, useRef } from 'react';
import { useWorkspace } from '../../context/WorkspaceContext';
import {
  Investor,
  InvestorStage,
  InvestorRoundType,
  InvestorInteraction
} from '../../types';
import { uploadToStorage } from '../../lib/supabase';
import { sound } from '../../utils/sound';
import { PatchAvatar } from '../common/PatchAvatar';
import {
  Briefcase,
  TrendingUp,
  IndianRupee,
  Calendar,
  Clock,
  Plus,
  UploadCloud,
  FileText,
  MessageSquare,
  ShieldCheck,
  Search,
  ExternalLink,
  ChevronRight,
  ArrowRight,
  CheckCircle2,
  AlertTriangle,
  User,
  X,
  Eye,
  Download,
  Phone,
  Mail,
  Building,
  Filter,
  CheckSquare,
  Pencil,
  Trash2,
  Link2,
  Paperclip,
  Check
} from 'lucide-react';

const PIPELINE_STAGES: { id: InvestorStage; label: string; description: string }[] = [
  { id: 'contacted', label: 'Lead / Inquiry', description: 'Initial outreach & inbound client brief' },
  { id: 'meeting_scheduled', label: 'Discovery Call', description: 'Intro call & scope alignment set' },
  { id: 'pitched', label: 'Proposal Sent', description: 'Creative brief, pricing & deck shared' },
  { id: 'due_diligence', label: 'Scope Review', description: 'Deliverables, KPIs & timeline review' },
  { id: 'term_sheet', label: 'Contracting', description: 'SOW, SLA & billing approval' },
  { id: 'committed', label: 'Active Client', description: 'Retainer live & production active' },
  { id: 'closed', label: 'Completed / Paused', description: 'Completed campaigns or archived clients' }
];

const ENGAGEMENT_TYPES: InvestorRoundType[] = [
  'Monthly Retainer',
  'Pilot Project',
  'One-Time Campaign',
  'Production & Shoot',
  'Web & Systems',
  'Custom Scope'
];

export const InvestorView: React.FC = () => {
  const {
    investors,
    addInvestor,
    updateInvestor,
    deleteInvestor,
    updateInvestorStage,
    addInvestorInteraction,
    addInvestorDocument,
    deleteInvestorDocument,
    updateInvestorRemarks,
    scheduleInvestorFollowUp,
    workspaceConfig,
    updateWorkspaceConfig,
    currentUser,
    users
  } = useWorkspace();

  const targetRevenue = Number(workspaceConfig.revenueTarget) || 0;
  const targetRevenueLabel = workspaceConfig.revenueTargetLabel || '';
  const targetRevenueDetails = workspaceConfig.revenueTargetDetails || '';

  // Search & Stage Filter
  const [searchTerm, setSearchTerm] = useState('');
  const [viewMode, setViewMode] = useState<'kanban' | 'table'>('kanban');
  const [selectedInvestorState, setSelectedInvestor] = useState<Investor | null>(investors[0] || null);
  const selectedInvestor = selectedInvestorState
    ? (investors.find(i => i.id === selectedInvestorState.id) || selectedInvestorState)
    : (investors[0] || null);

  // Modals
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [isLogInteractionOpen, setIsLogInteractionOpen] = useState(false);
  const [isUploadDocOpen, setIsUploadDocOpen] = useState(false);
  const [isScheduleFollowUpOpen, setIsScheduleFollowUpOpen] = useState(false);
  const [isTargetModalOpen, setIsTargetModalOpen] = useState(false);
  const [targetAmountInput, setTargetAmountInput] = useState('');
  const [targetLabelInput, setTargetLabelInput] = useState('');
  const [targetDetailsInput, setTargetDetailsInput] = useState('');

  // Form State: Edit Investor
  const [editName, setEditName] = useState('');
  const [editFirm, setEditFirm] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editWebsite, setEditWebsite] = useState('');
  const [editRelationshipOwnerId, setEditRelationshipOwnerId] = useState(currentUser.id);
  const [editStage, setEditStage] = useState<InvestorStage>('contacted');
  const [editDealSize, setEditDealSize] = useState('150000');
  const [editValuation, setEditValuation] = useState('');
  const [editRoundType, setEditRoundType] = useState<InvestorRoundType>('Monthly Retainer');
  const [editTargetCloseDate, setEditTargetCloseDate] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [editRemarks, setEditRemarks] = useState('');

  // Inline Remarks Editing
  const [isEditingRemarksInline, setIsEditingRemarksInline] = useState(false);
  const [inlineRemarksText, setInlineRemarksText] = useState('');

  // Form State: Add Client
  const [name, setName] = useState('');
  const [firm, setFirm] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [website, setWebsite] = useState('');
  const [relationshipOwnerId, setRelationshipOwnerId] = useState(currentUser.id);
  const [stage, setStage] = useState<InvestorStage>('contacted');
  const [dealSize, setDealSize] = useState('150000');
  const [valuation, setValuation] = useState('');
  const [roundType, setRoundType] = useState<InvestorRoundType>('Monthly Retainer');
  const [targetCloseDate, setTargetCloseDate] = useState('');
  const [notes, setNotes] = useState('');

  // Form State: Interaction Log
  const [interactionType, setInteractionType] = useState<'Email' | 'Video Call' | 'In-Person' | 'Pitch' | 'Due Diligence'>('Video Call');
  const [interactionDate, setInteractionDate] = useState(new Date().toISOString().split('T')[0]);
  const [interactionSummary, setInteractionSummary] = useState('');

  // Form State: Document Upload
  const [docMode, setDocMode] = useState<'file' | 'link'>('file');
  const [docName, setDocName] = useState('');
  const [docType, setDocType] = useState('application/pdf');
  const [docFile, setDocFile] = useState<File | null>(null);
  const [docUrl, setDocUrl] = useState('');
  const [isUploadingDoc, setIsUploadingDoc] = useState(false);
  const docFileInputRef = useRef<HTMLInputElement>(null);

  // Form State: Schedule Follow-up
  const [followUpDate, setFollowUpDate] = useState(
    new Date(Date.now() + 86400000 * 5).toISOString().split('T')[0]
  );
  const [followUpNote, setFollowUpNote] = useState('');

  // Pipeline Metrics
  const totalCommitted = investors
    .filter(i => i.stage === 'committed' || i.stage === 'closed')
    .reduce((sum, i) => sum + i.dealSize, 0);

  const totalPipelinePotential = investors
    .filter(i => i.stage !== 'closed' && i.stage !== 'passed')
    .reduce((sum, i) => sum + i.dealSize, 0);

  const revenueProgressPercent = targetRevenue > 0
    ? Math.min(100, Math.round((totalCommitted / targetRevenue) * 100))
    : 0;

  const openTargetModal = () => {
    sound.click();
    setTargetAmountInput(targetRevenue > 0 ? String(targetRevenue) : '');
    setTargetLabelInput(targetRevenueLabel);
    setTargetDetailsInput(targetRevenueDetails);
    setIsTargetModalOpen(true);
  };

  const handleSaveTargetSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsedAmount = Math.max(0, parseFloat(targetAmountInput) || 0);
    updateWorkspaceConfig({
      revenueTarget: parsedAmount,
      revenueTargetLabel: targetLabelInput.trim(),
      revenueTargetDetails: targetDetailsInput.trim()
    });
    sound.patchStamp();
    setIsTargetModalOpen(false);
  };

  const filteredInvestors = investors.filter(inv => {
    if (searchTerm.trim()) {
      const q = searchTerm.toLowerCase();
      return (
        inv.name.toLowerCase().includes(q) ||
        inv.firm.toLowerCase().includes(q) ||
        inv.notes.toLowerCase().includes(q)
      );
    }
    return true;
  });

  // Handle Add Client
  const handleAddInvestorSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !firm.trim()) {
      alert('Please enter client name and brand/company.');
      return;
    }

    const created = addInvestor({
      name: name.trim(),
      firm: firm.trim(),
      email: email.trim(),
      phone: phone.trim() || undefined,
      website: website.trim() || undefined,
      relationshipOwnerId,
      stage,
      dealSize: parseFloat(dealSize) || 150000,
      valuation: valuation ? parseFloat(valuation) : undefined,
      roundType,
      targetCloseDate: targetCloseDate || undefined,
      lastInteractionDate: new Date().toISOString().split('T')[0],
      notes: notes.trim()
    });

    setSelectedInvestor(created);
    setIsAddOpen(false);

    // Reset
    setName('');
    setFirm('');
    setEmail('');
    setPhone('');
    setWebsite('');
    setNotes('');
  };

  // Open Edit Modal
  const openEditModal = (inv: Investor) => {
    sound.click();
    setSelectedInvestor(inv);
    setEditName(inv.name);
    setEditFirm(inv.firm);
    setEditEmail(inv.email || '');
    setEditPhone(inv.phone || '');
    setEditWebsite(inv.website || '');
    setEditStage(inv.stage);
    setEditDealSize(inv.dealSize.toString());
    setEditValuation(inv.valuation ? inv.valuation.toString() : '');
    setEditRoundType(inv.roundType);
    setEditRelationshipOwnerId(inv.relationshipOwnerId);
    setEditTargetCloseDate(inv.targetCloseDate || '');
    setEditNotes(inv.notes || '');
    setEditRemarks(inv.remarks || inv.notes || '');
    setIsEditOpen(true);
  };

  // Handle Edit Client Submit
  const handleEditInvestorSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedInvestor || !editName.trim() || !editFirm.trim()) {
      alert('Please enter client name and brand/company.');
      return;
    }

    const updated: Investor = {
      ...selectedInvestor,
      name: editName.trim(),
      firm: editFirm.trim(),
      email: editEmail.trim(),
      phone: editPhone.trim() || undefined,
      website: editWebsite.trim() || undefined,
      stage: editStage,
      dealSize: parseFloat(editDealSize) || 0,
      valuation: editValuation ? parseFloat(editValuation) : undefined,
      roundType: editRoundType,
      relationshipOwnerId: editRelationshipOwnerId,
      targetCloseDate: editTargetCloseDate || undefined,
      notes: editRemarks.trim() || editNotes.trim(),
      remarks: editRemarks.trim()
    };

    updateInvestor(updated);
    setSelectedInvestor(updated);
    setIsEditOpen(false);
  };

  // Handle Save Inline Remarks
  const handleSaveInlineRemarks = () => {
    sound.patchStamp();
    if (!selectedInvestor) return;
    updateInvestorRemarks(selectedInvestor.id, inlineRemarksText.trim());
    const updated: Investor = {
      ...selectedInvestor,
      remarks: inlineRemarksText.trim(),
      notes: inlineRemarksText.trim()
    };
    setSelectedInvestor(updated);
    setIsEditingRemarksInline(false);
  };

  // Handle Delete Client
  const handleDeleteInvestor = (investorId: string) => {
    if (!confirm('Are you sure you want to delete this client from the pipeline?')) return;
    sound.click();
    deleteInvestor(investorId);
    if (selectedInvestor?.id === investorId) {
      const remaining = investors.filter(i => i.id !== investorId);
      setSelectedInvestor(remaining[0] || null);
    }
    setIsEditOpen(false);
  };

  // Handle Delete Document
  const handleDeleteDocument = (docId: string) => {
    if (!selectedInvestor) return;
    sound.click();
    deleteInvestorDocument(selectedInvestor.id, docId);
    const updated: Investor = {
      ...selectedInvestor,
      documents: (selectedInvestor.documents || []).filter(d => d.id !== docId)
    };
    setSelectedInvestor(updated);
  };

  // Handle Log Interaction
  const handleLogInteractionSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedInvestor || !interactionSummary.trim()) return;

    addInvestorInteraction(selectedInvestor.id, {
      date: interactionDate,
      type: interactionType,
      summary: interactionSummary.trim(),
      authorId: currentUser.id
    });

    const updated = investors.find(i => i.id === selectedInvestor.id);
    if (updated) setSelectedInvestor(updated);

    setIsLogInteractionOpen(false);
    setInteractionSummary('');
  };

  // Handle Document Upload
  const handleDocUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedInvestor) return;

    if (docMode === 'file' && !docFile) {
      alert('Please select a file to attach.');
      return;
    }

    if (docMode === 'link' && !docUrl.trim()) {
      alert('Please enter a valid document or cloud URL.');
      return;
    }

    let finalUrl = docUrl.trim();
    if (docMode === 'file' && docFile) {
      setIsUploadingDoc(true);
      try {
        const uploadPath = `clients/${Date.now()}-${docFile.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
        const { url } = await uploadToStorage(docFile, uploadPath, docFile.type);
        finalUrl = url;
      } catch (err) {
        console.error('Storage upload failed:', err);
        finalUrl = URL.createObjectURL(docFile);
      } finally {
        setIsUploadingDoc(false);
      }
    }

    const versionNum = (selectedInvestor.documents?.length || 0) + 1;
    await addInvestorDocument(selectedInvestor.id, {
      name: docName.trim() || (docMode === 'file' ? docFile?.name : 'External Cloud Resource') || 'Client Document',
      url: finalUrl,
      type: docMode === 'link' ? 'link' : docType,
      version: versionNum,
      uploadedBy: currentUser.id
    });

    const updated = investors.find(i => i.id === selectedInvestor.id);
    if (updated) setSelectedInvestor(updated);

    setIsUploadDocOpen(false);
    setDocName('');
    setDocFile(null);
    setDocUrl('');
  };

  // Handle Schedule Follow-up
  const handleScheduleFollowUpSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedInvestor || !followUpDate) return;

    scheduleInvestorFollowUp(selectedInvestor.id, followUpDate, followUpNote.trim() || undefined);

    const updated = investors.find(i => i.id === selectedInvestor.id);
    if (updated) setSelectedInvestor(updated);

    setIsScheduleFollowUpOpen(false);
    setFollowUpNote('');
  };

  return (
    <div className="space-y-10 pb-16">
      {/* Top Header */}
      <section className="border-b border-[#1d1c19]/14 pb-8">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
          <div>
            <div className="text-xs font-medium text-[#6e6b64] uppercase tracking-wider mb-2.5 flex items-center gap-2 font-mono">
              <span>DaaS.media HQ</span>
              <span>•</span>
              <span className="text-[#a02965] font-semibold">Client Pipeline</span>
              <span>•</span>
              <span>Retainers &amp; Accounts</span>
            </div>
            <h1 className="font-serif text-3xl sm:text-4xl text-[#111111] font-normal tracking-tight">
              Client accounts &amp; pipeline.
            </h1>
            <p className="text-[#6e6b64] text-sm sm:text-base mt-2 max-w-xl leading-relaxed">
              Onboarding stages, active retainers, creative deliverables, communication trails, and automated follow-up tasks.
            </p>
          </div>

          <div className="flex items-center gap-3 flex-wrap">
            <div className="inline-flex p-1 bg-[#eae7e1] border border-[#1d1c19]/14 rounded-full text-xs font-medium">
              <button
                onClick={() => setViewMode('kanban')}
                className={`px-4 py-1.5 rounded-full transition-all ${
                  viewMode === 'kanban' ? 'bg-white text-[#111111] shadow-xs font-semibold' : 'text-[#6e6b64] hover:text-[#111111]'
                }`}
              >
                Kanban
              </button>
              <button
                onClick={() => setViewMode('table')}
                className={`px-4 py-1.5 rounded-full transition-all ${
                  viewMode === 'table' ? 'bg-white text-[#111111] shadow-xs font-semibold' : 'text-[#6e6b64] hover:text-[#111111]'
                }`}
              >
                List
              </button>
            </div>

            <button
              onClick={() => {
                sound.click();
                setIsAddOpen(true);
              }}
              className="flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#111111] hover:bg-[#1e1d1a] text-[#ff86be] font-medium text-xs tracking-wide transition-all shadow-xs cursor-pointer"
            >
              <Plus size={15} />
              <span>Add Client</span>
            </button>
          </div>
        </div>

        {/* 4 Metric Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mt-8">
          <div className="p-5 rounded-2xl border border-[#1d1c19]/14 bg-[#f5f3ef] shadow-xs flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <span className="text-xs font-medium text-[#6e6b64]">Revenue Target</span>
                <button
                  type="button"
                  onClick={openTargetModal}
                  className="text-[10px] px-2.5 py-0.5 rounded-full border border-[#ff86be]/50 bg-[#ff86be]/20 hover:bg-[#ff86be]/35 text-[#a02965] font-mono font-semibold flex items-center gap-1 transition-all cursor-pointer"
                >
                  <Pencil size={10} />
                  <span>{targetRevenue > 0 ? 'EDIT GOAL' : 'SET GOAL'}</span>
                </button>
              </div>
              <div className="text-2xl lg:text-3xl font-normal text-[#111111] font-serif mt-1">
                {targetRevenue > 0 ? `₹${targetRevenue.toLocaleString('en-IN')}` : 'Not set'}
              </div>
              <span className="text-xs text-[#6e6b64] mt-1 block">
                {targetRevenueLabel || 'Click SET GOAL to enter your revenue target'}
              </span>
            </div>
            {targetRevenueDetails && (
              <p className="text-[11px] text-[#6e6b64] mt-2 pt-2 border-t border-[#1d1c19]/10 leading-snug">
                {targetRevenueDetails}
              </p>
            )}
          </div>

          <div className="p-5 rounded-2xl border border-[#1d1c19]/14 bg-[#f5f3ef] shadow-xs">
            <div className="flex items-center justify-between mb-1">
              <span className="text-xs font-medium text-[#6e6b64]">Active Retainers / Closed</span>
              <span className="text-xs text-[#a02965] font-semibold font-mono">{revenueProgressPercent}%</span>
            </div>
            <div className="text-2xl lg:text-3xl font-normal text-[#111111] font-serif mt-1">
              ₹{totalCommitted.toLocaleString('en-IN')}
            </div>
            {/* Visual Progress Bar */}
            <div className="w-full bg-[#1d1c19]/10 h-1.5 rounded-full mt-2.5 overflow-hidden">
              <div
                className="bg-[#ff86be] h-full rounded-full transition-all duration-500"
                style={{ width: `${revenueProgressPercent}%` }}
              />
            </div>
          </div>

          <div className="p-5 rounded-2xl border border-[#1d1c19]/14 bg-[#f5f3ef] shadow-xs">
            <span className="text-xs font-medium text-[#6e6b64] block mb-1">Active Pipeline Value</span>
            <div className="text-2xl lg:text-3xl font-normal text-[#111111] font-serif mt-1">
              ₹{totalPipelinePotential.toLocaleString('en-IN')}
            </div>
            <span className="text-xs text-[#6e6b64] mt-1 block">
              Across {investors.length} client account{investors.length === 1 ? '' : 's'}
            </span>
          </div>

          <div className="p-5 rounded-2xl border border-[#1d1c19]/14 bg-[#f5f3ef] shadow-xs">
            <span className="text-xs font-medium text-[#6e6b64] block mb-1">Conversion Velocity</span>
            <div className="text-2xl lg:text-3xl font-normal text-[#111111] font-serif mt-1 flex items-center gap-2">
              <span>{Math.round((investors.filter(i => i.stage === 'term_sheet' || i.stage === 'committed').length / (investors.length || 1)) * 100)}%</span>
              <span className="text-[10px] px-2 py-0.5 rounded-full border border-[#ff86be]/50 bg-[#ff86be]/20 text-[#a02965] font-medium">
                Active
              </span>
            </div>
            <span className="text-xs text-[#6e6b64] mt-1 block">Proposal to Active Client ratio</span>
          </div>
        </div>
      </section>

      {/* Main Pipeline Content Area */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left/Center Column: Kanban or Table */}
        <div className="lg:col-span-8 space-y-6">
          {/* Search bar */}
          <div className="relative">
            <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#6e6b64]" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search client name, brand/company, notes..."
              className="w-full bg-[#f5f3ef] border border-[#1d1c19]/14 focus:border-[#111111] focus:bg-white text-[#111111] text-xs pl-10 pr-4 py-2.5 rounded-full focus:outline-none transition-all"
            />
          </div>

          {viewMode === 'kanban' ? (
            /* KANBAN BOARD */
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
              {PIPELINE_STAGES.map(col => {
                const stageInvestors = filteredInvestors.filter(i => i.stage === col.id);
                const colTotal = stageInvestors.reduce((s, i) => s + i.dealSize, 0);

                return (
                  <div key={col.id} className="border border-[#1d1c19]/14 bg-[#f5f3ef] rounded-3xl flex flex-col min-h-[380px] shadow-xs overflow-hidden">
                    {/* Stage Header */}
                    <div className="p-4 border-b border-[#1d1c19]/14 bg-[#f5f3ef] flex items-center justify-between">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-xs text-[#111111] uppercase tracking-wide">{col.label}</span>
                          <span className="text-[11px] px-2 py-0.5 rounded-full border border-[#1d1c19]/14 bg-white text-[#6e6b64] font-medium">
                            {stageInvestors.length}
                          </span>
                        </div>
                        <span className="text-[11px] text-[#6e6b64] block mt-1">{col.description}</span>
                      </div>
                      {colTotal > 0 && (
                        <span className="text-xs font-semibold text-[#111111]">
                          ₹{colTotal >= 10000000 ? `${(colTotal / 10000000).toFixed(2)}Cr` : colTotal >= 100000 ? `${(colTotal / 100000).toFixed(1)}L` : `${Math.round(colTotal / 1000)}k`}
                        </span>
                      )}
                    </div>

                    {/* Stage Cards */}
                    <div className="p-3.5 space-y-3 flex-1 overflow-y-auto max-h-[500px]">
                      {stageInvestors.length === 0 ? (
                        <div className="h-32 border border-dashed border-[#1d1c19]/18 rounded-2xl flex items-center justify-center text-xs text-[#6e6b64] bg-white/40">
                          No clients in stage
                        </div>
                      ) : (
                        stageInvestors.map(inv => {
                          const isSelected = selectedInvestor?.id === inv.id;
                          const owner = users.find(u => u.id === inv.relationshipOwnerId);

                          return (
                            <div
                              key={inv.id}
                              onClick={() => {
                                sound.click();
                                setSelectedInvestor(inv);
                              }}
                              className={`p-4 rounded-2xl border transition-all cursor-pointer space-y-2.5 bg-white shadow-xs hover:shadow-sm ${
                                isSelected
                                  ? 'border-black ring-1 ring-black'
                                  : 'border-[#E5E5E7] hover:border-black/30'
                              }`}
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div>
                                  <h4 className="font-serif text-sm font-normal text-black">
                                    {inv.name}
                                  </h4>
                                  <span className="text-xs text-[#6E6E73] flex items-center gap-1.5 mt-0.5">
                                    <Building size={12} className="text-[#6E6E73]" />
                                    {inv.firm}
                                  </span>
                                </div>
                                <span className="text-xs font-semibold text-black px-2.5 py-0.5 rounded-full bg-[#F5F5F7] border border-[#E5E5E7] shrink-0">
                                  ₹{inv.dealSize >= 10000000 ? `${(inv.dealSize / 10000000).toFixed(2)}Cr` : inv.dealSize >= 100000 ? `${(inv.dealSize / 100000).toFixed(1)}L` : `${Math.round(inv.dealSize / 1000)}k`}
                                </span>
                              </div>

                              <div className="flex items-center justify-between text-xs text-[#6E6E73] pt-2 border-t border-[#E5E5E7]">
                                <span className="uppercase text-[10px] font-semibold">{inv.roundType}</span>
                                {owner && (
                                  <div className="flex items-center gap-1.5" title={`Owner: ${owner.name}`}>
                                    <PatchAvatar user={owner} size="sm" />
                                    <span className="text-xs text-black font-medium">{owner.callsign}</span>
                                  </div>
                                )}
                              </div>

                              {/* Stage advance shortcuts */}
                              <div className="flex items-center justify-between pt-1 text-xs">
                                <span className="text-[#6E6E73] font-mono text-[11px]">
                                  Last: {inv.lastInteractionDate}
                                </span>
                                <div className="flex items-center gap-1">
                                  {col.id !== 'closed' && (
                                    <button
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        const currentIdx = PIPELINE_STAGES.findIndex(s => s.id === col.id);
                                        if (currentIdx < PIPELINE_STAGES.length - 1) {
                                          updateInvestorStage(inv.id, PIPELINE_STAGES[currentIdx + 1].id);
                                        }
                                      }}
                                      className="px-2.5 py-1 rounded-full border border-[#E5E5E7] hover:border-black bg-white text-black text-[11px] font-medium flex items-center gap-1 transition-all"
                                      title="Advance stage"
                                    >
                                      <span>Advance</span>
                                      <ChevronRight size={11} />
                                    </button>
                                  )}
                                </div>
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            /* TABLE LIST VIEW */
            <div className="border border-[#1d1c19]/14 bg-white rounded-3xl overflow-x-auto shadow-xs">
              <table className="w-full min-w-[680px] text-left text-xs">
                <thead>
                  <tr className="border-b border-[#E5E5E7] bg-[#F5F5F7] text-[11px] text-[#6E6E73] uppercase font-semibold">
                    <th className="py-3.5 px-4">Client &amp; Brand</th>
                    <th className="py-3.5 px-4">Stage</th>
                    <th className="py-3.5 px-4">Engagement</th>
                    <th className="py-3.5 px-4 text-right">Retainer / Value</th>
                    <th className="py-3.5 px-4 text-right">Campaign Budget</th>
                    <th className="py-3.5 px-4">Account Lead</th>
                    <th className="py-3.5 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E5E7]">
                  {filteredInvestors.map(inv => {
                    const owner = users.find(u => u.id === inv.relationshipOwnerId);
                    return (
                      <tr
                        key={inv.id}
                        onClick={() => setSelectedInvestor(inv)}
                        className={`hover:bg-[#F5F5F7] cursor-pointer transition-colors ${
                          selectedInvestor?.id === inv.id ? 'bg-[#F5F5F7]' : ''
                        }`}
                      >
                        <td className="py-3.5 px-4">
                          <div className="font-semibold text-black">{inv.name}</div>
                          <div className="text-xs text-[#6E6E73]">{inv.firm}</div>
                        </td>
                        <td className="py-3.5 px-4">
                          <span className="px-2.5 py-0.5 rounded-full border border-[#E5E5E7] bg-white text-[10px] uppercase font-semibold text-black">
                            {inv.stage.replace('_', ' ')}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-black uppercase text-xs">
                          {inv.roundType}
                        </td>
                        <td className="py-3.5 px-4 text-right font-semibold text-black font-mono">
                          ₹{inv.dealSize.toLocaleString('en-IN')}
                        </td>
                        <td className="py-3.5 px-4 text-right text-[#6E6E73] font-mono">
                          {inv.valuation ? `₹${inv.valuation.toLocaleString('en-IN')}` : 'N/A'}
                        </td>
                        <td className="py-3.5 px-4">
                          {owner && (
                            <div className="flex items-center gap-1.5">
                              <PatchAvatar user={owner} size="sm" />
                              <span className="text-black font-medium">{owner.name}</span>
                            </div>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                openEditModal(inv);
                              }}
                              className="p-1.5 rounded-full border border-[#E5E5E7] hover:border-black bg-white text-[#6E6E73] hover:text-black transition-all"
                              title="Edit Client Profile"
                            >
                              <Pencil size={12} />
                            </button>
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedInvestor(inv);
                                setIsUploadDocOpen(true);
                              }}
                              className="p-1.5 rounded-full border border-[#E5E5E7] hover:border-black bg-white text-[#6E6E73] hover:text-black transition-all"
                              title="Attach Document or Link"
                            >
                              <Paperclip size={12} />
                            </button>
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedInvestor(inv);
                                setIsScheduleFollowUpOpen(true);
                              }}
                              className="px-2.5 py-1 rounded-full border border-[#E5E5E7] hover:border-black bg-white text-xs font-medium text-black transition-all"
                            >
                              Follow Up
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Right Column: Active Client Detail Drawer */}
        <div className="lg:col-span-4 border border-[#1d1c19]/14 bg-white rounded-3xl p-6 sm:p-7 space-y-6 shadow-xs">
          {selectedInvestor ? (
            <>
              {/* Profile Card */}
              <div>
                <div className="flex items-center justify-between pb-4 border-b border-[#E5E5E7]">
                  <div>
                    <span className="text-xs font-semibold text-[#a02965] uppercase tracking-wider block font-mono">Client Dossier</span>
                    <h2 className="font-serif text-2xl font-normal text-black mt-1">{selectedInvestor.name}</h2>
                    <span className="text-xs text-[#6E6E73] font-medium block mt-0.5">{selectedInvestor.firm}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => openEditModal(selectedInvestor)}
                      className="px-3 py-1 rounded-full border border-[#E5E5E7] hover:border-black bg-white text-black text-xs font-medium flex items-center gap-1.5 transition-all shadow-xs"
                      title="Edit Client Profile"
                    >
                      <Pencil size={11} />
                      <span>Edit</span>
                    </button>
                    <span className="text-xs px-3 py-1 rounded-full border border-[#111111] bg-[#111111] text-[#ff86be] font-medium uppercase">
                      {(PIPELINE_STAGES.find(s => s.id === selectedInvestor.stage)?.label || selectedInvestor.stage.replace('_', ' '))}
                    </span>
                  </div>
                </div>

                {/* Contact Strip */}
                <div className="mt-4 space-y-2 text-xs text-[#6E6E73]">
                  {selectedInvestor.email && (
                    <div className="flex items-center gap-2">
                      <Mail size={13} className="text-[#6E6E73]" />
                      <a href={`mailto:${selectedInvestor.email}`} className="text-black hover:underline font-medium">
                        {selectedInvestor.email}
                      </a>
                    </div>
                  )}
                  {selectedInvestor.phone && (
                    <div className="flex items-center gap-2">
                      <Phone size={13} className="text-[#6E6E73]" />
                      <span className="text-black font-medium">{selectedInvestor.phone}</span>
                    </div>
                  )}
                  {selectedInvestor.website && (
                    <div className="flex items-center gap-2">
                      <ExternalLink size={13} className="text-[#6E6E73]" />
                      <a href={selectedInvestor.website} target="_blank" rel="noreferrer" className="text-black hover:underline font-medium">
                        {selectedInvestor.website}
                      </a>
                    </div>
                  )}
                </div>
              </div>

              {/* Client Scope Grid */}
              <div className="p-4 rounded-2xl border border-[#1d1c19]/14 bg-[#f5f3ef] space-y-2.5 text-xs">
                <div className="flex justify-between">
                  <span className="text-[#6e6b64]">Retainer / Value:</span>
                  <span className="text-black font-semibold font-mono">₹{selectedInvestor.dealSize.toLocaleString('en-IN')}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#6e6b64]">Campaign Budget:</span>
                  <span className="text-black font-semibold font-mono">
                    {selectedInvestor.valuation ? `₹${selectedInvestor.valuation.toLocaleString('en-IN')}` : 'Custom / TBD'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#6e6b64]">Engagement:</span>
                  <span className="text-black font-semibold uppercase">{selectedInvestor.roundType}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#6e6b64]">Account Lead:</span>
                  <span className="text-black font-medium">
                    {users.find(u => u.id === selectedInvestor.relationshipOwnerId)?.name || 'Vijayrajkumar'}
                  </span>
                </div>
                {selectedInvestor.nextFollowUpDate && (
                  <div className="flex justify-between border-t border-[#E5E5E7] pt-2 text-emerald-700">
                    <span className="font-medium">Follow-Up Due:</span>
                    <span className="font-semibold font-mono">{selectedInvestor.nextFollowUpDate}</span>
                  </div>
                )}
              </div>

              {/* Remarks & Strategic Notes Card (Click to Edit) */}
              <div className="p-4 rounded-2xl border border-[#E5E5E7] bg-[#F5F5F7] space-y-3 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-xs uppercase tracking-wider text-black flex items-center gap-1.5">
                    <FileText size={13} className="text-[#6E6E73]" /> Client Brief &amp; Remarks
                  </span>
                  {!isEditingRemarksInline ? (
                    <button
                      onClick={() => {
                        sound.click();
                        setInlineRemarksText(selectedInvestor.remarks || selectedInvestor.notes || '');
                        setIsEditingRemarksInline(true);
                      }}
                      className="text-[11px] text-[#6E6E73] hover:text-black font-medium flex items-center gap-1 cursor-pointer"
                      title="Edit remarks inline"
                    >
                      <Pencil size={11} />
                      <span>Edit Remarks</span>
                    </button>
                  ) : (
                    <div className="flex items-center gap-1.5">
                      <button
                        onClick={() => setIsEditingRemarksInline(false)}
                        className="px-2.5 py-0.5 rounded-full border border-[#E5E5E7] bg-white text-[10px] text-[#6E6E73] hover:text-black font-medium cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        onClick={handleSaveInlineRemarks}
                        className="px-2.5 py-0.5 rounded-full bg-black text-white text-[10px] font-medium flex items-center gap-1 hover:bg-neutral-800 cursor-pointer"
                      >
                        <Check size={10} />
                        <span>Save</span>
                      </button>
                    </div>
                  )}
                </div>

                {!isEditingRemarksInline ? (
                  <div
                    onClick={() => {
                      sound.click();
                      setInlineRemarksText(selectedInvestor.remarks || selectedInvestor.notes || '');
                      setIsEditingRemarksInline(true);
                    }}
                    className="p-3 bg-white rounded-xl border border-[#E5E5E7] hover:border-black/40 cursor-pointer transition-all min-h-[60px] group"
                    title="Click here to edit remarks directly"
                  >
                    {selectedInvestor.remarks || selectedInvestor.notes ? (
                      <p className="text-black text-xs leading-relaxed whitespace-pre-wrap">
                        {selectedInvestor.remarks || selectedInvestor.notes}
                      </p>
                    ) : (
                      <p className="text-[#8E8E93] italic text-xs flex items-center gap-1.5">
                        <Pencil size={11} className="opacity-60 group-hover:opacity-100" />
                        <span>No brief notes logged yet. Click to add client feedback, deliverables, or retainer notes...</span>
                      </p>
                    )}
                  </div>
                ) : (
                  <div className="space-y-2">
                    <textarea
                      autoFocus
                      rows={3}
                      value={inlineRemarksText}
                      onChange={e => setInlineRemarksText(e.target.value)}
                      placeholder="Enter client remarks, campaign feedback, scope terms, or retainer notes..."
                      className="w-full bg-white border border-black rounded-xl p-3 text-xs text-black focus:outline-none focus:ring-1 focus:ring-black leading-relaxed resize-none"
                    />
                    <div className="flex items-center justify-between text-[10px] text-[#6E6E73]">
                      <span>Click Save to commit changes directly to the live dossier.</span>
                      <button
                        onClick={handleSaveInlineRemarks}
                        className="px-3 py-1 bg-black text-white rounded-full text-xs font-medium hover:bg-neutral-800 cursor-pointer transition-all"
                      >
                        Save Remarks
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Action Buttons */}
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  onClick={() => {
                    sound.click();
                    setIsLogInteractionOpen(true);
                  }}
                  className="px-4 py-2 rounded-full border border-[#E5E5E7] hover:bg-[#F5F5F7] text-black text-xs font-medium flex items-center justify-center gap-1.5 transition-all shadow-xs"
                >
                  <MessageSquare size={13} />
                  <span>Log Touchpoint</span>
                </button>
                <button
                  onClick={() => {
                    sound.click();
                    setIsScheduleFollowUpOpen(true);
                  }}
                  className="px-4 py-2 rounded-full bg-[#111111] hover:bg-[#1e1d1a] text-[#ff86be] font-medium text-xs flex items-center justify-center gap-1.5 transition-all shadow-xs"
                >
                  <Calendar size={13} />
                  <span>Schedule Task</span>
                </button>
              </div>

              {/* Deliverables & Vault Attachments */}
              <div className="space-y-3 pt-4 border-t border-[#E5E5E7]">
                <div className="flex items-center justify-between">
                  <span className="text-xs uppercase font-semibold text-black tracking-wider flex items-center gap-1.5">
                    <FileText size={13} className="text-black" />
                    <span>Deliverable Vault ({selectedInvestor.documents?.length || 0})</span>
                  </span>
                  <button
                    onClick={() => {
                      sound.click();
                      setIsUploadDocOpen(true);
                    }}
                    className="px-2.5 py-1 rounded-full border border-[#E5E5E7] hover:border-black bg-white text-xs font-medium text-black flex items-center gap-1 transition-all shadow-xs cursor-pointer"
                    title="Attach brief, contract, or asset link"
                  >
                    <Plus size={12} />
                    <span>Attach File / Link</span>
                  </button>
                </div>

                <div className="space-y-2">
                  {!selectedInvestor.documents || selectedInvestor.documents.length === 0 ? (
                    <div
                      onClick={() => {
                        sound.click();
                        setIsUploadDocOpen(true);
                      }}
                      className="p-4 border border-dashed border-[#E5E5E7] hover:border-black rounded-2xl text-center text-xs text-[#6E6E73] bg-[#F5F5F7] hover:bg-white cursor-pointer transition-all space-y-1"
                    >
                      <p className="font-medium text-black">No briefs, SOWs, or deliverables attached yet.</p>
                      <p className="text-[11px] text-[#6E6E73]">+ Click here to attach briefs, contracts, or cloud links</p>
                    </div>
                  ) : (
                    selectedInvestor.documents.map(doc => (
                      <div key={doc.id} className="p-3 rounded-2xl border border-[#E5E5E7] bg-[#F5F5F7] flex items-center justify-between gap-2">
                        <div className="truncate flex items-center gap-2">
                          <Paperclip size={13} className="text-[#6E6E73] shrink-0" />
                          <div className="truncate">
                            <div className="text-xs font-semibold text-black truncate">{doc.name}</div>
                            <span className="text-[10px] text-[#6E6E73] font-mono">
                              v{doc.version}.0 · {doc.uploadedAt}
                            </span>
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {doc.url && (
                            <a
                              href={doc.url}
                              target="_blank"
                              rel="noreferrer"
                              download={doc.name}
                              className="p-1.5 rounded-full border border-[#E5E5E7] bg-white hover:border-black text-black transition-all"
                              title="Download / View document"
                            >
                              <Download size={12} />
                            </a>
                          )}
                          <button
                            onClick={() => handleDeleteDocument(doc.id)}
                            className="p-1.5 rounded-full border border-[#E5E5E7] bg-white hover:border-red-300 text-[#6E6E73] hover:text-red-600 transition-all cursor-pointer"
                            title="Delete attachment"
                          >
                            <Trash2 size={12} />
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>

              {/* Interaction Timeline Log */}
              <div className="space-y-3 pt-4 border-t border-[#E5E5E7]">
                <span className="text-xs uppercase font-semibold text-black tracking-wider block">
                  Interaction Timeline ({selectedInvestor.interactions?.length || 0})
                </span>

                <div className="space-y-2.5 max-h-[300px] overflow-y-auto pr-1">
                  {!selectedInvestor.interactions || selectedInvestor.interactions.length === 0 ? (
                    <p className="text-xs text-[#6E6E73] italic">No interactions logged yet.</p>
                  ) : (
                    selectedInvestor.interactions.map(int => {
                      const author = users.find(u => u.id === int.authorId);
                      return (
                        <div key={int.id} className="p-3.5 rounded-2xl border border-[#E5E5E7] bg-[#F5F5F7] space-y-1.5 text-xs">
                          <div className="flex items-center justify-between text-[11px] text-[#6E6E73]">
                            <span className="px-2 py-0.5 rounded-full border border-[#E5E5E7] bg-white uppercase text-black font-semibold">
                              {int.type}
                            </span>
                            <span className="font-mono">{int.date}</span>
                          </div>
                          <p className="text-black leading-relaxed">{int.summary}</p>
                          {author && (
                            <span className="text-[11px] text-[#6E6E73] block">
                              By {author.name}
                            </span>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            </>
          ) : (
            <div className="py-20 text-center text-[#6E6E73] text-xs">
              Select a client to inspect engagement terms, touchpoints, and deliverables.
            </div>
          )}
        </div>
      </div>

      {/* ADD CLIENT MODAL */}
      {isAddOpen && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white text-black border border-[#E5E5E7] rounded-3xl max-w-lg w-full p-6 sm:p-8 space-y-6 max-h-[90vh] overflow-y-auto shadow-2xl">
            <div className="flex items-center justify-between pb-4 border-b border-[#E5E5E7]">
              <div>
                <span className="text-xs font-semibold text-[#a02965] uppercase tracking-wider font-mono">New Client Account</span>
                <h3 className="font-serif text-xl sm:text-2xl font-normal text-black">
                  Onboard Client
                </h3>
              </div>
              <button
                onClick={() => setIsAddOpen(false)}
                className="text-[#6E6E73] hover:text-black transition-colors p-1.5 rounded-full hover:bg-[#F5F5F7] cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleAddInvestorSubmit} className="space-y-4 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#6E6E73] uppercase tracking-wider mb-1.5">Client Contact Name *</label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Vijayrajkumar"
                    className="w-full bg-[#F5F5F7] border border-[#E5E5E7] rounded-xl px-3.5 py-2 text-xs text-black focus:outline-none focus:border-black focus:bg-white transition-all"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#6E6E73] uppercase tracking-wider mb-1.5">Brand / Company *</label>
                  <input
                    type="text"
                    required
                    value={firm}
                    onChange={(e) => setFirm(e.target.value)}
                    placeholder="e.g. Acme Studio"
                    className="w-full bg-[#F5F5F7] border border-[#E5E5E7] rounded-xl px-3.5 py-2 text-xs text-black focus:outline-none focus:border-black focus:bg-white transition-all"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#6E6E73] uppercase tracking-wider mb-1.5">Email Address</label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="client@company.com"
                    className="w-full bg-[#F5F5F7] border border-[#E5E5E7] rounded-xl px-3.5 py-2 text-xs text-black focus:outline-none focus:border-black focus:bg-white transition-all"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#6E6E73] uppercase tracking-wider mb-1.5">Phone / WhatsApp</label>
                  <input
                    type="text"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+91 98000 00000"
                    className="w-full bg-[#F5F5F7] border border-[#E5E5E7] rounded-xl px-3.5 py-2 text-xs text-black focus:outline-none focus:border-black focus:bg-white transition-all"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#6E6E73] uppercase tracking-wider mb-1.5">Pipeline Stage *</label>
                  <select
                    value={stage}
                    onChange={(e) => setStage(e.target.value as InvestorStage)}
                    className="w-full bg-[#F5F5F7] border border-[#E5E5E7] rounded-xl px-3.5 py-2 text-xs text-black focus:outline-none focus:border-black focus:bg-white transition-all"
                  >
                    {PIPELINE_STAGES.map(s => (
                      <option key={s.id} value={s.id}>{s.label}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#6E6E73] uppercase tracking-wider mb-1.5">Retainer / Value (₹ INR) *</label>
                  <input
                    type="number"
                    value={dealSize}
                    onChange={(e) => setDealSize(e.target.value)}
                    placeholder="150000"
                    className="w-full bg-[#F5F5F7] border border-[#E5E5E7] rounded-xl px-3.5 py-2 text-xs text-black focus:outline-none focus:border-black focus:bg-white font-mono transition-all"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#6E6E73] uppercase tracking-wider mb-1.5">Engagement Type</label>
                  <select
                    value={roundType}
                    onChange={(e) => setRoundType(e.target.value as InvestorRoundType)}
                    className="w-full bg-[#F5F5F7] border border-[#E5E5E7] rounded-xl px-3.5 py-2 text-xs text-black focus:outline-none focus:border-black focus:bg-white transition-all"
                  >
                    {ENGAGEMENT_TYPES.map(r => (
                      <option key={r} value={r}>{r}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#6E6E73] uppercase tracking-wider mb-1.5">Campaign Budget (₹ INR)</label>
                  <input
                    type="number"
                    value={valuation}
                    onChange={(e) => setValuation(e.target.value)}
                    placeholder="500000"
                    className="w-full bg-[#F5F5F7] border border-[#E5E5E7] rounded-xl px-3.5 py-2 text-xs text-black focus:outline-none focus:border-black focus:bg-white font-mono transition-all"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#6E6E73] uppercase tracking-wider mb-1.5">Account Lead</label>
                  <select
                    value={relationshipOwnerId}
                    onChange={(e) => setRelationshipOwnerId(e.target.value)}
                    className="w-full bg-[#F5F5F7] border border-[#E5E5E7] rounded-xl px-3.5 py-2 text-xs text-black focus:outline-none focus:border-black focus:bg-white transition-all"
                  >
                    {users.map(u => (
                      <option key={u.id} value={u.id}>{u.name} ({u.callsign})</option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#6E6E73] uppercase tracking-wider mb-1.5">Initial Brief &amp; Scope Notes</label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Campaign goals, channels, deliverables, timeline expectations..."
                  className="w-full bg-[#F5F5F7] border border-[#E5E5E7] rounded-xl px-3.5 py-2 text-xs text-black focus:outline-none focus:border-black focus:bg-white transition-all resize-none"
                />
              </div>

              <div className="pt-4 border-t border-[#E5E5E7] flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setIsAddOpen(false)}
                  className="px-4 py-2 rounded-full border border-[#E5E5E7] hover:bg-[#F5F5F7] text-black text-xs font-medium transition-all"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-full bg-[#111111] hover:bg-[#1e1d1a] text-[#ff86be] font-medium text-xs shadow-xs transition-all"
                >
                  Enroll Client
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* LOG CLIENT TOUCHPOINT MODAL */}
      {isLogInteractionOpen && selectedInvestor && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white text-black border border-[#E5E5E7] rounded-3xl max-w-md w-full p-6 sm:p-8 space-y-5 text-xs shadow-2xl">
            <div className="flex items-center justify-between pb-4 border-b border-[#E5E5E7]">
              <div>
                <span className="text-xs font-semibold text-[#a02965] uppercase tracking-wider font-mono">Log Touchpoint</span>
                <h3 className="font-serif text-xl font-normal text-black mt-0.5">
                  {selectedInvestor.name}
                </h3>
              </div>
              <button
                onClick={() => setIsLogInteractionOpen(false)}
                className="text-[#6E6E73] hover:text-black transition-colors p-1.5 rounded-full hover:bg-[#F5F5F7] cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleLogInteractionSubmit} className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#6E6E73] uppercase tracking-wider mb-1.5">Interaction Type</label>
                  <select
                    value={interactionType}
                    onChange={(e) => setInteractionType(e.target.value as any)}
                    className="w-full bg-[#F5F5F7] border border-[#E5E5E7] rounded-xl px-3.5 py-2 text-xs text-black focus:outline-none focus:border-black focus:bg-white transition-all"
                  >
                    <option value="Video Call">Discovery / Video Call</option>
                    <option value="Email">Email</option>
                    <option value="In-Person">In-Person / Shoot</option>
                    <option value="Pitch">Proposal Walkthrough</option>
                    <option value="Due Diligence">Scope / Campaign Review</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#6E6E73] uppercase tracking-wider mb-1.5">Date</label>
                  <input
                    type="date"
                    required
                    value={interactionDate}
                    onChange={(e) => setInteractionDate(e.target.value)}
                    className="w-full bg-[#F5F5F7] border border-[#E5E5E7] rounded-xl px-3.5 py-2 text-xs text-black focus:outline-none focus:border-black focus:bg-white font-mono transition-all"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#6E6E73] uppercase tracking-wider mb-1.5">Discussion Summary &amp; Action Points</label>
                <textarea
                  rows={4}
                  required
                  value={interactionSummary}
                  onChange={(e) => setInteractionSummary(e.target.value)}
                  placeholder="Client feedback, deliverable approvals, creative direction, next steps..."
                  className="w-full bg-[#F5F5F7] border border-[#E5E5E7] rounded-xl px-3.5 py-2 text-xs text-black focus:outline-none focus:border-black focus:bg-white transition-all resize-none leading-relaxed"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-[#E5E5E7]">
                <button
                  type="button"
                  onClick={() => setIsLogInteractionOpen(false)}
                  className="px-4 py-2 rounded-full border border-[#E5E5E7] hover:bg-[#F5F5F7] text-black text-xs font-medium transition-all"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-full bg-black hover:opacity-90 text-white font-medium text-xs shadow-xs transition-all"
                >
                  Save to Timeline
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* EDIT CLIENT PROFILE MODAL */}
      {isEditOpen && selectedInvestor && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white text-black border border-[#E5E5E7] rounded-3xl max-w-lg w-full p-6 sm:p-8 space-y-5 max-h-[90vh] overflow-y-auto shadow-2xl">
            <div className="flex items-center justify-between pb-4 border-b border-[#E5E5E7]">
              <div>
                <span className="text-xs font-semibold text-[#a02965] uppercase tracking-wider font-mono">Edit Client Profile</span>
                <h3 className="font-serif text-2xl font-normal text-black mt-0.5">
                  {selectedInvestor.name} ({selectedInvestor.firm})
                </h3>
              </div>
              <button
                onClick={() => setIsEditOpen(false)}
                className="text-[#6E6E73] hover:text-black transition-colors p-1.5 rounded-full hover:bg-[#F5F5F7] cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleEditInvestorSubmit} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#6E6E73] uppercase tracking-wider mb-1.5">Client Contact Name *</label>
                  <input
                    type="text"
                    required
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    className="w-full bg-[#F5F5F7] border border-[#E5E5E7] rounded-xl px-3.5 py-2 text-xs text-black focus:outline-none focus:border-black focus:bg-white transition-all"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#6E6E73] uppercase tracking-wider mb-1.5">Brand / Company *</label>
                  <input
                    type="text"
                    required
                    value={editFirm}
                    onChange={(e) => setEditFirm(e.target.value)}
                    className="w-full bg-[#F5F5F7] border border-[#E5E5E7] rounded-xl px-3.5 py-2 text-xs text-black focus:outline-none focus:border-black focus:bg-white transition-all"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#6E6E73] uppercase tracking-wider mb-1.5">Email</label>
                  <input
                    type="email"
                    value={editEmail}
                    onChange={(e) => setEditEmail(e.target.value)}
                    className="w-full bg-[#F5F5F7] border border-[#E5E5E7] rounded-xl px-3.5 py-2 text-xs text-black focus:outline-none focus:border-black focus:bg-white transition-all"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#6E6E73] uppercase tracking-wider mb-1.5">Phone</label>
                  <input
                    type="tel"
                    value={editPhone}
                    onChange={(e) => setEditPhone(e.target.value)}
                    className="w-full bg-[#F5F5F7] border border-[#E5E5E7] rounded-xl px-3.5 py-2 text-xs text-black focus:outline-none focus:border-black focus:bg-white transition-all"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#6E6E73] uppercase tracking-wider mb-1.5">Website</label>
                  <input
                    type="url"
                    value={editWebsite}
                    onChange={(e) => setEditWebsite(e.target.value)}
                    className="w-full bg-[#F5F5F7] border border-[#E5E5E7] rounded-xl px-3.5 py-2 text-xs text-black focus:outline-none focus:border-black focus:bg-white transition-all"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#6E6E73] uppercase tracking-wider mb-1.5">Pipeline Stage</label>
                  <select
                    value={editStage}
                    onChange={(e) => setEditStage(e.target.value as InvestorStage)}
                    className="w-full bg-[#F5F5F7] border border-[#E5E5E7] rounded-xl px-3.5 py-2 text-xs text-black focus:outline-none focus:border-black focus:bg-white transition-all"
                  >
                    {PIPELINE_STAGES.map(s => (
                      <option key={s.id} value={s.id}>{s.label}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#6E6E73] uppercase tracking-wider mb-1.5">Engagement Type</label>
                  <select
                    value={editRoundType}
                    onChange={(e) => setEditRoundType(e.target.value as InvestorRoundType)}
                    className="w-full bg-[#F5F5F7] border border-[#E5E5E7] rounded-xl px-3.5 py-2 text-xs text-black focus:outline-none focus:border-black focus:bg-white transition-all"
                  >
                    {ENGAGEMENT_TYPES.map(r => (
                      <option key={r} value={r}>{r}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#6E6E73] uppercase tracking-wider mb-1.5">Retainer / Value (₹ INR)</label>
                  <input
                    type="number"
                    value={editDealSize}
                    onChange={(e) => setEditDealSize(e.target.value)}
                    className="w-full bg-[#F5F5F7] border border-[#E5E5E7] rounded-xl px-3.5 py-2 text-xs text-black focus:outline-none focus:border-black focus:bg-white font-mono transition-all"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#6E6E73] uppercase tracking-wider mb-1.5">Campaign Budget (₹ INR)</label>
                  <input
                    type="number"
                    value={editValuation}
                    onChange={(e) => setEditValuation(e.target.value)}
                    placeholder="Custom / TBD"
                    className="w-full bg-[#F5F5F7] border border-[#E5E5E7] rounded-xl px-3.5 py-2 text-xs text-black focus:outline-none focus:border-black focus:bg-white font-mono transition-all"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#6E6E73] uppercase tracking-wider mb-1.5">Account Lead</label>
                  <select
                    value={editRelationshipOwnerId}
                    onChange={(e) => setEditRelationshipOwnerId(e.target.value)}
                    className="w-full bg-[#F5F5F7] border border-[#E5E5E7] rounded-xl px-3.5 py-2 text-xs text-black focus:outline-none focus:border-black focus:bg-white transition-all"
                  >
                    {users.map(u => (
                      <option key={u.id} value={u.id}>{u.name} ({u.callsign})</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#6E6E73] uppercase tracking-wider mb-1.5">Target Close Date</label>
                  <input
                    type="date"
                    value={editTargetCloseDate}
                    onChange={(e) => setEditTargetCloseDate(e.target.value)}
                    className="w-full bg-[#F5F5F7] border border-[#E5E5E7] rounded-xl px-3.5 py-2 text-xs text-black focus:outline-none focus:border-black focus:bg-white font-mono transition-all"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#6E6E73] uppercase tracking-wider mb-1.5">Client Brief &amp; Scope Notes</label>
                <textarea
                  rows={3}
                  value={editRemarks}
                  onChange={(e) => setEditRemarks(e.target.value)}
                  placeholder="Client feedback, deliverable schedule, scope boundaries, billing requirements..."
                  className="w-full bg-[#F5F5F7] border border-[#E5E5E7] rounded-xl px-3.5 py-2 text-xs text-black focus:outline-none focus:border-black focus:bg-white transition-all resize-none leading-relaxed"
                />
              </div>

              <div className="pt-4 border-t border-[#E5E5E7] flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => handleDeleteInvestor(selectedInvestor.id)}
                  className="px-3.5 py-2 rounded-full border border-red-200 text-red-600 hover:bg-red-50 text-xs font-medium flex items-center gap-1.5 transition-all cursor-pointer"
                >
                  <Trash2 size={13} />
                  <span>Delete Client</span>
                </button>

                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => setIsEditOpen(false)}
                    className="px-4 py-2 rounded-full border border-[#E5E5E7] hover:bg-[#F5F5F7] text-black text-xs font-medium transition-all cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-5 py-2 rounded-full bg-black hover:opacity-90 text-white font-medium text-xs shadow-xs transition-all cursor-pointer"
                  >
                    Save Changes
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* UPLOAD / ATTACH DOCUMENT MODAL */}
      {isUploadDocOpen && selectedInvestor && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white text-black border border-[#E5E5E7] rounded-3xl max-w-md w-full p-6 sm:p-8 space-y-5 text-xs shadow-2xl">
            <div className="flex items-center justify-between pb-4 border-b border-[#E5E5E7]">
              <div>
                <span className="text-xs font-semibold text-[#6E6E73] uppercase tracking-wider">Dossier Vault • Attach Document</span>
                <h3 className="font-serif text-xl font-normal text-black mt-0.5">
                  {selectedInvestor.name} ({selectedInvestor.firm})
                </h3>
              </div>
              <button
                onClick={() => setIsUploadDocOpen(false)}
                className="text-[#6E6E73] hover:text-black transition-colors p-1.5 rounded-full hover:bg-[#F5F5F7] cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            {/* Mode Switcher: Local File vs Cloud URL */}
            <div className="inline-flex p-1 bg-[#F5F5F7] border border-[#E5E5E7] rounded-full text-xs font-medium w-full">
              <button
                type="button"
                onClick={() => setDocMode('file')}
                className={`flex-1 py-1.5 rounded-full text-center transition-all cursor-pointer ${
                  docMode === 'file'
                    ? 'bg-white text-black shadow-xs font-semibold'
                    : 'text-[#6E6E73] hover:text-black'
                }`}
              >
                Upload Local File
              </button>
              <button
                type="button"
                onClick={() => setDocMode('link')}
                className={`flex-1 py-1.5 rounded-full text-center transition-all cursor-pointer ${
                  docMode === 'link'
                    ? 'bg-white text-black shadow-xs font-semibold'
                    : 'text-[#6E6E73] hover:text-black'
                }`}
              >
                Attach Cloud URL / Link
              </button>
            </div>

            <form onSubmit={handleDocUploadSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-[#6E6E73] uppercase tracking-wider mb-1.5">Document Title / Label *</label>
                <input
                  type="text"
                  required
                  value={docName}
                  onChange={(e) => setDocName(e.target.value)}
                  placeholder="e.g. DaaS_Client_Scope_Brief_2026.pdf"
                  className="w-full bg-[#F5F5F7] border border-[#E5E5E7] rounded-xl px-3.5 py-2 text-xs text-black focus:outline-none focus:border-black focus:bg-white transition-all"
                />
              </div>

              {docMode === 'file' ? (
                <div>
                  <label className="block text-xs font-medium text-[#6E6E73] uppercase tracking-wider mb-1.5">Select File (PDF, Brief, SOW, Asset Deck)</label>
                  <input
                    ref={docFileInputRef}
                    type="file"
                    onChange={(e) => {
                      if (e.target.files && e.target.files.length > 0) {
                        const f = e.target.files[0];
                        setDocFile(f);
                        if (!docName) setDocName(f.name);
                      }
                    }}
                    className="hidden"
                  />
                  <div
                    onClick={() => docFileInputRef.current?.click()}
                    className="p-5 border border-dashed border-[#E5E5E7] hover:border-black rounded-2xl bg-[#F5F5F7] hover:bg-white text-center cursor-pointer transition-all"
                  >
                    {docFile ? (
                      <div className="flex items-center justify-center gap-2 text-black">
                        <CheckCircle2 size={16} className="text-emerald-600" />
                        <span className="font-medium truncate">{docFile.name}</span>
                      </div>
                    ) : (
                      <div className="space-y-1.5">
                        <UploadCloud size={22} className="mx-auto text-[#6E6E73]" />
                        <span className="text-xs text-black font-medium block">Click to browse file from device</span>
                        <span className="text-[11px] text-[#6E6E73] block">Stored securely in Supabase storage</span>
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <div>
                  <label className="block text-xs font-medium text-[#6E6E73] uppercase tracking-wider mb-1.5">Cloud Document URL *</label>
                  <div className="relative">
                    <Link2 size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#6E6E73]" />
                    <input
                      type="url"
                      required
                      value={docUrl}
                      onChange={(e) => setDocUrl(e.target.value)}
                      placeholder="https://docsend.com/view/... or Google Drive link"
                      className="w-full bg-[#F5F5F7] border border-[#E5E5E7] rounded-xl pl-9 pr-3.5 py-2 text-xs text-black focus:outline-none focus:border-black focus:bg-white transition-all font-mono"
                    />
                  </div>
                  <span className="text-[11px] text-[#6E6E73] block mt-1">Notion, Google Drive, Figma, Frame.io, or brief link</span>
                </div>
              )}

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-[#E5E5E7]">
                <button
                  type="button"
                  onClick={() => setIsUploadDocOpen(false)}
                  className="px-4 py-2 rounded-full border border-[#E5E5E7] hover:bg-[#F5F5F7] text-black text-xs font-medium transition-all cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isUploadingDoc}
                  className="px-5 py-2 rounded-full bg-black hover:opacity-90 text-white font-medium text-xs shadow-xs transition-all cursor-pointer"
                >
                  {isUploadingDoc ? 'Attaching...' : 'Attach to Dossier'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* SCHEDULE FOLLOW-UP TASK MODAL */}
      {isScheduleFollowUpOpen && selectedInvestor && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white text-black border border-[#E5E5E7] rounded-3xl max-w-md w-full p-6 sm:p-8 space-y-5 text-xs shadow-2xl">
            <div className="flex items-center justify-between pb-4 border-b border-[#E5E5E7]">
              <div>
                <span className="text-xs font-semibold text-[#6E6E73] uppercase tracking-wider">Autonomous Task</span>
                <h3 className="font-serif text-xl font-normal text-black mt-0.5">
                  Schedule Follow-Up Task
                </h3>
              </div>
              <button
                onClick={() => setIsScheduleFollowUpOpen(false)}
                className="text-[#6E6E73] hover:text-black transition-colors p-1.5 rounded-full hover:bg-[#F5F5F7] cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleScheduleFollowUpSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-[#6E6E73] uppercase tracking-wider mb-1.5">Target Follow-Up Date</label>
                <input
                  type="date"
                  required
                  value={followUpDate}
                  onChange={(e) => setFollowUpDate(e.target.value)}
                  className="w-full bg-[#F5F5F7] border border-[#E5E5E7] rounded-xl px-3.5 py-2 text-xs text-black focus:outline-none focus:border-black focus:bg-white font-mono transition-all"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#6E6E73] uppercase tracking-wider mb-1.5">Action Task Details</label>
                <textarea
                  rows={3}
                  value={followUpNote}
                  onChange={(e) => setFollowUpNote(e.target.value)}
                  placeholder={`Send revised scope & creative deck to ${selectedInvestor.name} (${selectedInvestor.firm})`}
                  className="w-full bg-[#F5F5F7] border border-[#E5E5E7] rounded-xl px-3.5 py-2 text-xs text-black focus:outline-none focus:border-black focus:bg-white transition-all resize-none leading-relaxed"
                />
              </div>

              <div className="p-3.5 rounded-2xl border border-[#1d1c19]/14 bg-[#f5f3ef] text-xs text-[#6e6b64] leading-relaxed">
                ⚡ This automatically creates a high-priority task in the **Tasks Kanban** assigned to the account lead.
              </div>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-[#E5E5E7]">
                <button
                  type="button"
                  onClick={() => setIsScheduleFollowUpOpen(false)}
                  className="px-4 py-2 rounded-full border border-[#E5E5E7] hover:bg-[#F5F5F7] text-black text-xs font-medium transition-all"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-full bg-[#111111] hover:bg-[#1e1d1a] text-[#ff86be] font-medium text-xs shadow-xs transition-all"
                >
                  Schedule & Create Task
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* SET REVENUE TARGET MODAL */}
      {isTargetModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white text-black border border-[#E5E5E7] rounded-3xl max-w-md w-full p-6 sm:p-8 space-y-5 text-xs shadow-2xl">
            <div className="flex items-center justify-between pb-4 border-b border-[#E5E5E7]">
              <div>
                <span className="text-xs font-semibold text-[#a02965] uppercase tracking-wider font-mono">CEO Goal Configuration</span>
                <h3 className="font-serif text-xl font-normal text-black mt-0.5">
                  Set Revenue Target &amp; Details
                </h3>
              </div>
              <button
                onClick={() => setIsTargetModalOpen(false)}
                className="text-[#6E6E73] hover:text-black transition-colors p-1.5 rounded-full hover:bg-[#F5F5F7] cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleSaveTargetSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-[#6E6E73] uppercase tracking-wider mb-1.5">Target Revenue (₹ INR) *</label>
                <input
                  type="number"
                  min="0"
                  required
                  value={targetAmountInput}
                  onChange={(e) => setTargetAmountInput(e.target.value)}
                  placeholder="Enter your revenue target amount"
                  className="w-full bg-[#F5F5F7] border border-[#E5E5E7] rounded-xl px-3.5 py-2.5 text-xs text-black focus:outline-none focus:border-black focus:bg-white font-mono transition-all"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#6E6E73] uppercase tracking-wider mb-1.5">Target Scope / Period Label</label>
                <input
                  type="text"
                  value={targetLabelInput}
                  onChange={(e) => setTargetLabelInput(e.target.value)}
                  placeholder="e.g. Q1 2027 Monthly Retainer Target"
                  className="w-full bg-[#F5F5F7] border border-[#E5E5E7] rounded-xl px-3.5 py-2.5 text-xs text-black focus:outline-none focus:border-black focus:bg-white transition-all"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#6E6E73] uppercase tracking-wider mb-1.5">Target Details &amp; Breakdown</label>
                <textarea
                  rows={3}
                  value={targetDetailsInput}
                  onChange={(e) => setTargetDetailsInput(e.target.value)}
                  placeholder="Add client targets, retainer breakdown, production milestones, or notes..."
                  className="w-full bg-[#F5F5F7] border border-[#E5E5E7] rounded-xl px-3.5 py-2.5 text-xs text-black focus:outline-none focus:border-black focus:bg-white transition-all resize-none leading-relaxed"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-[#E5E5E7]">
                <button
                  type="button"
                  onClick={() => setIsTargetModalOpen(false)}
                  className="px-4 py-2 rounded-full border border-[#E5E5E7] hover:bg-[#F5F5F7] text-black text-xs font-medium transition-all"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-full bg-[#111111] hover:bg-[#1e1d1a] text-[#ff86be] font-medium text-xs shadow-xs transition-all"
                >
                  Save Target
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export const ClientsView = InvestorView;
