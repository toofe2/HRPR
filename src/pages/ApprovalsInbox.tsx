import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  RefreshCw,
  CheckCircle2,
  XCircle,
  CornerUpLeft,
  Eye,
  Filter,
  Search,
  AlertTriangle,
  Clock,
  FileText,
  GitBranch,
  User,
  Building2,
  CalendarDays,
} from 'lucide-react';
import { ApprovalService } from '../services/approvalService';

type ApprovalActionType = 'approved' | 'rejected' | 'returned';

type ApprovalRequestRow = {
  id: string;
  request_number?: string | null;
  page_name?: string | null;
  page_display_name?: string | null;

  status?: string | null; // pending/approved/rejected...
  priority?: string | null;
  created_at?: string | null;
  due_date?: string | null;

  requester_id?: string | null;
  requester_name?: string | null;
  requester_email?: string | null;

  office_id?: string | null;
  office_name?: string | null;

  request_data?: any; // json
};

type RequestDetails = ApprovalRequestRow & {
  actions: Array<{
    id: string;
    action: string;
    comments?: string | null;
    action_date?: string | null;
    created_at?: string | null;
    approver_name?: string | null;
    step_name?: string | null;
  }>;
};

const PRIORITY_BADGE: Record<string, { label: string; cls: string }> = {
  low: { label: 'Low', cls: 'bg-gray-100 text-gray-700' },
  normal: { label: 'Normal', cls: 'bg-blue-100 text-blue-700' },
  high: { label: 'High', cls: 'bg-red-100 text-red-700' },
};

function safeText(v: any) {
  if (v === null || v === undefined) return '';
  return String(v);
}

function fmtDateTime(v?: string | null) {
  if (!v) return '';
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return v;
  return d.toLocaleString();
}

function guessTitle(row: ApprovalRequestRow) {
  // If your view has page display name use it; else fallback to page_name
  return row.page_display_name || row.page_name || 'Approval Request';
}

function extractSummary(row: ApprovalRequestRow) {
  // Try to extract common fields from request_data for better cards
  const data = row.request_data || {};
  const amount = data.amount ?? data.total_amount ?? null;
  const type = data.advance_type ?? data.type ?? data.request_type ?? null;
  const reason = data.reason ?? data.description ?? null;

  const parts: string[] = [];
  if (type) parts.push(`Type: ${type}`);
  if (amount !== null && amount !== undefined) parts.push(`Amount: ${amount}`);
  if (reason) parts.push(`Reason: ${String(reason).slice(0, 60)}${String(reason).length > 60 ? '…' : ''}`);

  return parts.length ? parts.join(' • ') : 'Open to view details';
}

export default function ApprovalsInbox() {
  const navigate = useNavigate();

  const [loading, setLoading] = useState(false);
  const [acting, setActing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [rows, setRows] = useState<ApprovalRequestRow[]>([]);

  const [query, setQuery] = useState('');
  const [pageFilter, setPageFilter] = useState<string>('all');
  const [priorityFilter, setPriorityFilter] = useState<string>('all');

  const [detailsOpen, setDetailsOpen] = useState(false);
  const [selected, setSelected] = useState<ApprovalRequestRow | null>(null);
  const [details, setDetails] = useState<RequestDetails | null>(null);
  const [detailsLoading, setDetailsLoading] = useState(false);

  const [actionType, setActionType] = useState<ApprovalActionType>('approved');
  const [comment, setComment] = useState('');

  const loadInbox = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await ApprovalService.getPendingRequestsForUser();
      if (!res.success) throw new Error(res.error || 'Failed to load pending requests');

      // Some implementations may return everything pending, not only mine.
      // We will check canApprove per item when needed (in details).
      setRows((res.data as any) || []);
    } catch (e: any) {
      console.error(e);
      setError(e?.message || 'Failed to load inbox');
      setRows([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadInbox();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const pageOptions = useMemo(() => {
    const map = new Map<string, string>();
    rows.forEach((r) => {
      const key = safeText(r.page_name || r.page_display_name);
      const label = safeText(r.page_display_name || r.page_name);
      if (key) map.set(key, label || key);
    });
    return Array.from(map.entries()).map(([value, label]) => ({ value, label }));
  }, [rows]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();

    return rows.filter((r) => {
      const title = guessTitle(r).toLowerCase();
      const num = safeText(r.request_number).toLowerCase();
      const requester = `${safeText(r.requester_name)} ${safeText(r.requester_email)}`.toLowerCase();
      const summary = extractSummary(r).toLowerCase();

      const matchesQuery =
        !q ||
        title.includes(q) ||
        num.includes(q) ||
        requester.includes(q) ||
        summary.includes(q);

      const matchesPage =
        pageFilter === 'all' ||
        safeText(r.page_display_name || r.page_name) === pageFilter ||
        safeText(r.page_name) === pageFilter;

      const matchesPriority =
        priorityFilter === 'all' || safeText(r.priority || 'normal') === priorityFilter;

      return matchesQuery && matchesPage && matchesPriority;
    });
  }, [rows, query, pageFilter, priorityFilter]);

  const openDetails = async (row: ApprovalRequestRow) => {
    setSelected(row);
    setDetailsOpen(true);
    setDetails(null);
    setComment('');
    setActionType('approved');
    setDetailsLoading(true);
    setError(null);

    try {
      // Check permission
      const can = await ApprovalService.canApproveRequest(row.id);
      if (!can.success) throw new Error(can.error || 'Failed to check permission');
      if (!can.data) {
        throw new Error('You cannot approve this request (permission denied).');
      }

      const det = await ApprovalService.getRequestDetails(row.id);
      if (!det.success || !det.data) throw new Error(det.error || 'Failed to load request details');

      setDetails(det.data as any);
    } catch (e: any) {
      console.error(e);
      setError(e?.message || 'Failed to open details');
    } finally {
      setDetailsLoading(false);
    }
  };

  const performAction = async () => {
    if (!selected) return;

    setActing(true);
    setError(null);
    try {
      const res = await ApprovalService.processAction({
        request_id: selected.id,
        action: actionType,
        comments: comment.trim() || null,
        attachments: [],
      } as any);

      if (!res.success) throw new Error(res.error || 'Failed to process action');

      // refresh inbox
      await loadInbox();
      setDetailsOpen(false);
      setSelected(null);
      setDetails(null);
    } catch (e: any) {
      console.error(e);
      setError(e?.message || 'Failed to process action');
    } finally {
      setActing(false);
    }
  };

  return (
    <div className="min-h-screen bg-gray-100">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Header */}
        <div className="flex items-center justify-between mb-6">
          <button onClick={() => navigate('/')} className="flex items-center text-gray-600 hover:text-gray-900">
            <ArrowLeft className="h-5 w-5 mr-2" />
            Back to Dashboard
          </button>

          <button
            onClick={loadInbox}
            className="inline-flex items-center px-3 py-2 text-sm bg-white border border-gray-200 rounded-lg shadow-sm hover:bg-gray-50"
            disabled={loading}
          >
            <RefreshCw className={`h-4 w-4 mr-2 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>

        {/* Card */}
        <div className="bg-white shadow-lg rounded-lg overflow-hidden border border-gray-100">
          <div className="px-6 py-4 border-b border-gray-200 flex items-center justify-between">
            <div>
              <h2 className="text-xl font-semibold text-gray-800">Approvals Inbox</h2>
              <p className="mt-1 text-sm text-gray-500">
                Review and process approval requests assigned to you
              </p>
            </div>
            <div className="inline-flex p-3 rounded-lg bg-gray-600">
              <GitBranch className="h-6 w-6 text-white" />
            </div>
          </div>

          {/* Filters */}
          <div className="px-6 py-4 border-b border-gray-200">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div className="relative">
                <Search className="h-4 w-4 text-gray-400 absolute left-3 top-3" />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  className="pl-9 w-full rounded-lg border-gray-300 focus:border-blue-500 focus:ring-blue-500"
                  placeholder="Search (number, requester, page, reason...)"
                />
              </div>

              <div className="relative">
                <Filter className="h-4 w-4 text-gray-400 absolute left-3 top-3" />
                <select
                  value={pageFilter}
                  onChange={(e) => setPageFilter(e.target.value)}
                  className="pl-9 w-full rounded-lg border-gray-300 focus:border-blue-500 focus:ring-blue-500"
                >
                  <option value="all">All Pages</option>
                  {pageOptions.map((p) => (
                    <option key={p.value} value={p.value}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="relative">
                <Filter className="h-4 w-4 text-gray-400 absolute left-3 top-3" />
                <select
                  value={priorityFilter}
                  onChange={(e) => setPriorityFilter(e.target.value)}
                  className="pl-9 w-full rounded-lg border-gray-300 focus:border-blue-500 focus:ring-blue-500"
                >
                  <option value="all">All Priorities</option>
                  <option value="low">Low</option>
                  <option value="normal">Normal</option>
                  <option value="high">High</option>
                </select>
              </div>
            </div>

            {error && (
              <div className="mt-3 text-sm text-red-600 flex items-center">
                <AlertTriangle className="h-4 w-4 mr-2" />
                {error}
              </div>
            )}
          </div>

          {/* List */}
          <div className="p-6">
            {loading ? (
              <div className="text-sm text-gray-600">Loading...</div>
            ) : filtered.length === 0 ? (
              <div className="text-sm text-gray-600">No pending approvals.</div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {filtered.map((r) => {
                  const pr = safeText(r.priority || 'normal');
                  const prBadge = PRIORITY_BADGE[pr] || PRIORITY_BADGE.normal;

                  return (
                    <div
                      key={r.id}
                      className="bg-white border border-gray-200 rounded-lg shadow-sm hover:shadow-md transition-shadow overflow-hidden"
                    >
                      <div className="p-5">
                        <div className="flex items-start justify-between gap-3">
                          <div>
                            <div className="text-sm text-gray-500">
                              {r.request_number ? `#${r.request_number}` : 'Request'}
                            </div>
                            <div className="mt-1 text-lg font-medium text-gray-900">
                              {guessTitle(r)}
                            </div>
                            <div className="mt-2 text-sm text-gray-600">
                              {extractSummary(r)}
                            </div>
                          </div>

                          <span className={`inline-flex items-center px-3 py-1 rounded-full text-xs ${prBadge.cls}`}>
                            {prBadge.label}
                          </span>
                        </div>

                        <div className="mt-4 space-y-1 text-xs text-gray-500">
                          <div className="flex items-center gap-2">
                            <User className="h-3.5 w-3.5" />
                            <span>{r.requester_name || r.requester_email || 'Requester'}</span>
                          </div>
                          {!!r.office_name && (
                            <div className="flex items-center gap-2">
                              <Building2 className="h-3.5 w-3.5" />
                              <span>{r.office_name}</span>
                            </div>
                          )}
                          {!!r.created_at && (
                            <div className="flex items-center gap-2">
                              <CalendarDays className="h-3.5 w-3.5" />
                              <span>Created: {fmtDateTime(r.created_at)}</span>
                            </div>
                          )}
                          {!!r.due_date && (
                            <div className="flex items-center gap-2">
                              <Clock className="h-3.5 w-3.5" />
                              <span>Due: {fmtDateTime(r.due_date)}</span>
                            </div>
                          )}
                        </div>

                        <div className="mt-4 flex flex-wrap gap-2">
                          <button
                            onClick={() => openDetails(r)}
                            className="inline-flex items-center px-3 py-2 rounded-lg bg-white border border-gray-200 text-gray-700 hover:bg-gray-50 text-sm"
                          >
                            <Eye className="h-4 w-4 mr-2" />
                            Review
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Details Modal */}
        {detailsOpen && selected && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
            <div className="w-full max-w-4xl bg-white rounded-lg shadow-xl overflow-hidden">
              <div className="px-6 py-4 border-b border-gray-200 flex items-center justify-between">
                <div>
                  <div className="text-sm text-gray-500">
                    {selected.request_number ? `#${selected.request_number}` : 'Request Details'}
                  </div>
                  <h3 className="text-lg font-semibold text-gray-900">{guessTitle(selected)}</h3>
                </div>
                <button
                  onClick={() => {
                    setDetailsOpen(false);
                    setSelected(null);
                    setDetails(null);
                    setError(null);
                  }}
                  className="text-gray-600 hover:text-gray-900"
                >
                  <XCircle className="h-5 w-5" />
                </button>
              </div>

              <div className="p-6 grid grid-cols-1 lg:grid-cols-3 gap-6">
                {/* Main */}
                <div className="lg:col-span-2 space-y-4">
                  <div className="border border-gray-200 rounded-lg p-4">
                    <div className="text-sm font-medium text-gray-900 flex items-center gap-2">
                      <FileText className="h-4 w-4 text-gray-500" />
                      Request Data
                    </div>

                    {detailsLoading ? (
                      <div className="mt-2 text-sm text-gray-600">Loading details...</div>
                    ) : !details ? (
                      <div className="mt-2 text-sm text-gray-600">
                        No details available.
                      </div>
                    ) : (
                      <div className="mt-3 text-sm text-gray-700">
                        <pre className="bg-gray-50 border border-gray-200 rounded-lg p-3 overflow-auto text-xs">
{JSON.stringify(details.request_data || {}, null, 2)}
                        </pre>
                      </div>
                    )}
                  </div>

                  <div className="border border-gray-200 rounded-lg p-4">
                    <div className="text-sm font-medium text-gray-900">Approval Timeline</div>

                    {detailsLoading ? (
                      <div className="mt-2 text-sm text-gray-600">Loading timeline...</div>
                    ) : !details?.actions?.length ? (
                      <div className="mt-2 text-sm text-gray-600">No actions yet.</div>
                    ) : (
                      <div className="mt-3 space-y-3">
                        {details.actions.map((a) => (
                          <div key={a.id} className="flex items-start gap-3">
                            <div className="h-2 w-2 rounded-full bg-gray-400 mt-2" />
                            <div className="flex-1">
                              <div className="text-sm text-gray-900">
                                <span className="font-medium">{a.step_name || 'Step'}</span>
                                {' • '}
                                <span className="text-gray-600">{a.action}</span>
                              </div>
                              <div className="text-xs text-gray-500">
                                {a.approver_name || 'Approver'} • {a.action_date || a.created_at}
                              </div>
                              {a.comments && (
                                <div className="mt-1 text-sm text-gray-700 whitespace-pre-wrap">
                                  {a.comments}
                                </div>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                {/* Actions */}
                <div className="lg:col-span-1">
                  <div className="border border-gray-200 rounded-lg p-4">
                    <div className="text-sm font-medium text-gray-900">Your Action</div>

                    <div className="mt-3 space-y-3">
                      <div>
                        <label className="block text-sm font-medium text-gray-700">Action</label>
                        <select
                          value={actionType}
                          onChange={(e) => setActionType(e.target.value as ApprovalActionType)}
                          className="mt-1 w-full rounded-lg border-gray-300 focus:border-blue-500 focus:ring-blue-500"
                        >
                          <option value="approved">Approve</option>
                          <option value="returned">Return</option>
                          <option value="rejected">Reject</option>
                        </select>
                      </div>

                      <div>
                        <label className="block text-sm font-medium text-gray-700">
                          Comment (optional)
                        </label>
                        <textarea
                          value={comment}
                          onChange={(e) => setComment(e.target.value)}
                          rows={4}
                          className="mt-1 w-full rounded-lg border-gray-300 focus:border-blue-500 focus:ring-blue-500"
                          placeholder="Add a comment..."
                        />
                      </div>

                      <button
                        onClick={performAction}
                        disabled={acting || detailsLoading}
                        className={`w-full inline-flex items-center justify-center px-4 py-2 rounded-lg text-white text-sm disabled:opacity-60 ${
                          actionType === 'approved'
                            ? 'bg-green-600 hover:bg-green-700'
                            : actionType === 'rejected'
                            ? 'bg-red-600 hover:bg-red-700'
                            : 'bg-orange-600 hover:bg-orange-700'
                        }`}
                      >
                        {actionType === 'approved' ? (
                          <>
                            <CheckCircle2 className="h-4 w-4 mr-2" />
                            Approve
                          </>
                        ) : actionType === 'rejected' ? (
                          <>
                            <XCircle className="h-4 w-4 mr-2" />
                            Reject
                          </>
                        ) : (
                          <>
                            <CornerUpLeft className="h-4 w-4 mr-2" />
                            Return
                          </>
                        )}
                      </button>

                      <button
                        onClick={() => {
                          setDetailsOpen(false);
                          setSelected(null);
                          setDetails(null);
                          setError(null);
                        }}
                        className="w-full inline-flex items-center justify-center px-4 py-2 rounded-lg bg-white border border-gray-200 text-gray-700 hover:bg-gray-50 text-sm"
                      >
                        Close
                      </button>
                    </div>

                    <div className="mt-4 text-xs text-gray-500">
                      Approve/Reject/Return will be recorded in the approval timeline.
                    </div>
                  </div>
                </div>
              </div>

              {!!error && (
                <div className="px-6 pb-6">
                  <div className="text-sm text-red-600 flex items-center">
                    <AlertTriangle className="h-4 w-4 mr-2" />
                    {error}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
