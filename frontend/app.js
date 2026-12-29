const API_BASE =
  window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1'
    ? 'http://localhost:5000/api'
    : 'https://clientvault-wbmp.onrender.com/api';

let isRegisterMode = false;
let currentUser = null;
let allCustomers = [];
let pendingDeleteId = null;

const ISD_PHONE_REGEX = /^\+[1-9]\d{0,2}[\s-]?(?:\d[\s-]?){6,14}$/;
const LOCK_ICON_SVG = `<svg class="w-3 h-3 shrink-0 text-amber-400" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><rect x="4" y="11" width="16" height="9" rx="2" /><path stroke-linecap="round" d="M8 11V7a4 4 0 018 0v4" /></svg>`;

function showToast(message, type = 'success') {
  const toast = document.getElementById('toast');
  toast.textContent = message;
  toast.className =
    type === 'error'
      ? 'fixed top-5 right-5 z-[60] px-4 py-3 rounded-lg border text-sm font-medium shadow-2xl bg-red-950/95 border-red-500/40 text-red-200'
      : 'fixed top-5 right-5 z-[60] px-4 py-3 rounded-lg border text-sm font-medium shadow-2xl bg-emerald-950/95 border-emerald-500/40 text-emerald-200';
  clearTimeout(toast._timer);
  toast._timer = setTimeout(() => toast.classList.add('hidden'), 3500);
}

async function apiRequest(path, options = {}) {
  const token = localStorage.getItem('cv_token');
  const headers = { 'Content-Type': 'application/json', ...(options.headers || {}) };
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(`${API_BASE}${path}`, { ...options, headers });
  const data = await res.json().catch(() => ({}));

  if (!res.ok) {
    throw new Error(data.error || data.message || `Request failed (${res.status})`);
  }
  return data;
}

function getInitials(name = '') {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || '')
    .join('') || '?';
}

function escapeHtml(value = '') {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// Render masked PII as a lock pill badge, or unmasked values as crisp monospace
function renderPiiValue(value = '') {
  const text = String(value ?? '');
  if (text.includes('****')) {
    return `<span title="Masked by server for your role" class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-amber-500/10 border border-amber-500/25 text-amber-200 font-mono text-xs whitespace-nowrap">${LOCK_ICON_SVG}<span>${escapeHtml(text)}</span></span>`;
  }
  return `<span class="font-mono text-xs sm:text-[13px] text-slate-300 whitespace-nowrap">${escapeHtml(text)}</span>`;
}

// Mobile Sidebar helpers
function openSidebar() {
  document.getElementById('sidebar').classList.remove('-translate-x-full');
  document.getElementById('sidebar-backdrop').classList.remove('hidden');
}

function closeSidebar() {
  document.getElementById('sidebar').classList.add('-translate-x-full');
  document.getElementById('sidebar-backdrop').classList.add('hidden');
}

// Update auth card heading between Sign In and Register modes
function setAuthPanel() {
  const title = document.getElementById('auth-title');
  const subtitle = document.getElementById('auth-subtitle');

  title.textContent = isRegisterMode ? 'Create a ClientVault account' : 'Sign in to ClientVault';
  subtitle.textContent = isRegisterMode
    ? 'New accounts start as read-only Viewer (masked PII) until promoted by an admin.'
    : 'JWT-protected customer record management.';
}

function showAuthView() {
  document.getElementById('auth-view').classList.remove('hidden');
  document.getElementById('dashboard-view').classList.add('hidden');
  setAuthPanel();
}

function showDashboardView() {
  document.getElementById('auth-view').classList.add('hidden');
  document.getElementById('dashboard-view').classList.remove('hidden');

  const displayName = currentUser.name || 'User';
  document.getElementById('user-name').textContent = displayName;
  document.getElementById('user-email').textContent = currentUser.email || '';
  document.getElementById('user-avatar').textContent = getInitials(displayName);

  const badge = document.getElementById('role-badge');
  const maskBanner = document.getElementById('mask-banner');
  const maskBannerRole = document.getElementById('mask-banner-role');
  const role = currentUser.role || 'viewer';
  const isAdmin = role === 'admin';
  const isManager = role === 'manager';
  const isMasked = !isAdmin && !isManager;
  const canAdd = role === 'admin' || role === 'manager' || role === 'staff';
  const canExport = role !== 'viewer';

  const roleStyles = {
    admin: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30',
    manager: 'bg-sky-500/15 text-sky-400 border-sky-500/30',
    staff: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
    viewer: 'bg-slate-500/15 text-slate-300 border-slate-500/30',
  };

  badge.textContent = role.toUpperCase();
  badge.className = `px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold uppercase tracking-wider border ${roleStyles[role] || roleStyles.viewer}`;

  maskBannerRole.textContent = role.toUpperCase();
  maskBanner.classList.toggle('hidden', !isMasked);
  document.getElementById('open-add-modal').classList.toggle('hidden', !canAdd);
  document.getElementById('export-csv-btn').classList.toggle('hidden', !canExport);
  document.getElementById('admin-nav').classList.toggle('hidden', !isAdmin);
  switchDashboardTab('customers');
}

function updateKPIs() {
  const total = allCustomers.length;
  const active = allCustomers.filter((c) => c.status === 'active').length;
  const lead = allCustomers.filter((c) => c.status === 'lead').length;
  const inactive = allCustomers.filter((c) => c.status === 'inactive').length;

  const pct = (n) => (total === 0 ? 0 : Math.round((n / total) * 100));
  const activePct = pct(active);
  const leadPct = pct(lead);
  const inactivePct = total === 0 ? 0 : Math.max(0, 100 - activePct - leadPct);

  document.getElementById('kpi-total').textContent = total;
  document.getElementById('kpi-active').textContent = active;
  document.getElementById('kpi-lead').textContent = lead;
  document.getElementById('kpi-inactive').textContent = inactive;

  document.getElementById('pct-active').textContent = `${activePct}%`;
  document.getElementById('pct-lead').textContent = `${leadPct}%`;
  document.getElementById('pct-inactive').textContent = `${inactivePct}%`;

  document.getElementById('bar-active').style.width = `${activePct}%`;
  document.getElementById('bar-lead').style.width = `${leadPct}%`;
  document.getElementById('bar-inactive').style.width = `${inactivePct}%`;
  document.getElementById('pipeline-summary').textContent = `${active} / ${total} active`;
}

function getFilteredCustomers() {
  const query = document.getElementById('search-input').value.trim().toLowerCase();
  const status = document.getElementById('status-filter').value;

  return allCustomers.filter((c) => {
    const matchesStatus = status === 'all' || c.status === status;
    const matchesQuery =
      !query ||
      (c.fullName || '').toLowerCase().includes(query) ||
      (c.email || '').toLowerCase().includes(query) ||
      (c.company || '').toLowerCase().includes(query) ||
      (c.phone || '').toLowerCase().includes(query);
    return matchesStatus && matchesQuery;
  });
}

function renderCustomers() {
  const tbody = document.getElementById('customers-tbody');
  const emptyState = document.getElementById('empty-state');
  const rows = getFilteredCustomers();
  const role = currentUser?.role || 'viewer';
  const canEdit = role === 'admin' || role === 'manager';
  const canDelete = role === 'admin';

  if (rows.length === 0) {
    tbody.innerHTML = '';
    emptyState.classList.remove('hidden');
    return;
  }
  emptyState.classList.add('hidden');

  tbody.innerHTML = rows
    .map((c) => {
      const statusStyles = {
        active: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30',
        lead: 'bg-sky-500/15 text-sky-400 border-sky-500/30',
        inactive: 'bg-slate-500/15 text-slate-300 border-slate-500/30',
      };
      const badgeClass = statusStyles[c.status] || statusStyles.inactive;

      const actionsHtml = canEdit || canDelete
        ? `${canEdit ? `<button data-edit="${c._id}" class="px-3 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs text-slate-200 transition">Edit</button>` : ''}
           ${canDelete ? `<button data-delete="${c._id}" class="px-3 py-1.5 rounded-md bg-red-500/10 hover:bg-red-500/20 border border-red-500/30 text-xs text-red-300 ml-1.5 transition">Delete</button>` : ''}`
        : `<span class="text-xs text-slate-500 italic">Read-Only</span>`;

      return `
        <tr data-row="${c._id}" class="hover:bg-slate-800/35 cursor-pointer transition">
          <td class="px-5 sm:px-6 py-4 font-semibold text-white whitespace-nowrap">
            <div class="flex items-center gap-3">
              <span class="w-8 h-8 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-xs font-bold flex items-center justify-center shrink-0">
                ${escapeHtml(getInitials(c.fullName))}
              </span>
              <span>${escapeHtml(c.fullName)}</span>
            </div>
          </td>
          <td class="px-5 sm:px-6 py-4">${renderPiiValue(c.email)}</td>
          <td class="px-5 sm:px-6 py-4">${renderPiiValue(c.phone)}</td>
          <td class="px-5 sm:px-6 py-4 text-slate-300">${escapeHtml(c.company)}</td>
          <td class="px-5 sm:px-6 py-4">
            <span class="px-2.5 py-0.5 rounded-full text-[11px] font-mono font-bold uppercase border ${badgeClass}">
              ${escapeHtml(c.status)}
            </span>
          </td>
          <td class="px-5 sm:px-6 py-4 text-right whitespace-nowrap">${actionsHtml}</td>
        </tr>`;
    })
    .join('');

  tbody.querySelectorAll('[data-row]').forEach((row) => {
    row.addEventListener('click', (e) => {
      if (e.target.closest('button')) return;
      openCustomerModal(row.dataset.row);
    });
  });
  tbody.querySelectorAll('[data-edit]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      openCustomerModal(btn.dataset.edit);
    });
  });
  tbody.querySelectorAll('[data-delete]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      openDeleteModal(btn.dataset.delete);
    });
  });
}

async function loadCustomers() {
  const data = await apiRequest('/customers');
  allCustomers = data.customers || data.data || (Array.isArray(data) ? data : []);
  updateKPIs();
  renderCustomers();
}

function switchDashboardTab(tab) {
  const sections = {
    customers: document.getElementById('customers-section'),
    users: document.getElementById('users-section'),
    audit: document.getElementById('audit-section'),
  };
  const tabs = {
    customers: document.getElementById('tab-customers'),
    users: document.getElementById('tab-users'),
    audit: document.getElementById('tab-audit'),
  };
  const titles = {
    customers: 'Customer Overview',
    users: 'User Management',
    audit: 'Audit Log',
  };
  const activeClass = 'w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium bg-emerald-500/10 text-emerald-400 border border-emerald-500/25 transition';
  const idleClass = 'w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium text-slate-400 hover:text-slate-100 hover:bg-slate-800/70 border border-transparent transition';

  Object.keys(sections).forEach((key) => {
    sections[key].classList.toggle('hidden', key !== tab);
    tabs[key].className = key === tab ? activeClass : idleClass;
  });

  document.getElementById('page-title').textContent = titles[tab] || 'ClientVault';
  closeSidebar();
}

async function loadUsers() {
  const tbody = document.getElementById('users-tbody');
  const data = await apiRequest('/users');
  const users = data.data || [];
  const roles = ['admin', 'manager', 'staff', 'viewer'];
  const adminCount = users.filter((u) => u.role === 'admin').length;
  const lastAdminTip = 'Assign another admin before changing or deleting this account.';

  tbody.innerHTML = users
    .map((u) => {
      const isSelf = u._id === currentUser?.id || u._id === currentUser?._id;
      const isLastAdmin = u.role === 'admin' && adminCount <= 1;
      const options = roles
        .map((r) => `<option value="${r}" ${u.role === r ? 'selected' : ''}>${r.toUpperCase()}</option>`)
        .join('');

      return `
        <tr class="hover:bg-slate-800/30 transition">
          <td class="px-6 py-4 font-medium text-white">${escapeHtml(u.name)}</td>
          <td class="px-6 py-4 font-mono text-xs sm:text-[13px] text-slate-300">${escapeHtml(u.email)}</td>
          <td class="px-6 py-4">
            <select data-user-role="${u._id}" data-prev-role="${u.role}" ${isLastAdmin ? `disabled title="${lastAdminTip}"` : ''} class="px-2.5 py-1.5 rounded-lg bg-[#131b2b] border border-slate-700 text-xs font-mono font-semibold text-white focus:outline-none focus:border-emerald-500 disabled:opacity-50 disabled:cursor-not-allowed">
              ${options}
            </select>
          </td>
          <td class="px-6 py-4 text-right">
            ${isSelf
              ? `<span ${isLastAdmin ? `title="${lastAdminTip}"` : ''} class="text-xs text-slate-500 italic">Current User${isLastAdmin ? ' (Last Admin)' : ''}</span>`
              : `<button data-delete-user="${u._id}" data-delete-user-name="${escapeHtml(u.email)}" ${isLastAdmin ? `disabled title="${lastAdminTip}"` : ''} class="px-3 py-1.5 rounded-md bg-red-500/10 hover:bg-red-500/20 border border-red-500/30 text-xs text-red-300 transition disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-red-500/10">Delete</button>`}
          </td>
        </tr>`;
    })
    .join('');

  tbody.querySelectorAll('[data-user-role]').forEach((select) => {
    select.addEventListener('change', async () => {
      try {
        await apiRequest(`/users/${select.dataset.userRole}/role`, {
          method: 'PUT',
          body: JSON.stringify({ role: select.value }),
        });
        showToast('User role updated');
        await loadUsers();
      } catch (err) {
        select.value = select.dataset.prevRole;
        showToast(err.message, 'error');
        await loadUsers();
      }
    });
  });

  tbody.querySelectorAll('[data-delete-user]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (!confirm(`Delete user "${btn.dataset.deleteUserName}"?`)) return;
      try {
        await apiRequest(`/users/${btn.dataset.deleteUser}`, { method: 'DELETE' });
        showToast('User deleted');
        await loadUsers();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  });
}

async function loadAuditLogs() {
  const tbody = document.getElementById('audit-tbody');
  const emptyState = document.getElementById('audit-empty-state');
  const data = await apiRequest('/audit');
  const logs = data.data || [];

  if (logs.length === 0) {
    tbody.innerHTML = '';
    emptyState.classList.remove('hidden');
    return;
  }
  emptyState.classList.add('hidden');

  tbody.innerHTML = logs
    .map((log) => {
      const actor = log.actor ? `${log.actor.name || ''} (${log.actor.email || ''})` : 'Unknown';
      const ts = log.createdAt ? new Date(log.createdAt).toLocaleString() : '-';
      return `
        <tr class="hover:bg-slate-800/30 transition">
          <td class="px-6 py-3.5 text-slate-400 font-mono whitespace-nowrap text-xs">${escapeHtml(ts)}</td>
          <td class="px-6 py-3.5 text-slate-200">${escapeHtml(actor)}</td>
          <td class="px-6 py-3.5">
            <span class="px-2.5 py-0.5 rounded-full text-[11px] font-mono font-bold uppercase border bg-slate-800 border-slate-700 text-emerald-300">
              ${escapeHtml(log.action)}
            </span>
          </td>
          <td class="px-6 py-3.5 font-mono text-xs text-slate-300">${escapeHtml(log.target)}</td>
        </tr>`;
    })
    .join('');
}

// Slide-over Customer Drawer
function openCustomerModal(customerId = null) {
  const drawer = document.getElementById('customer-drawer');
  const backdrop = document.getElementById('drawer-backdrop');
  const panel = document.getElementById('drawer-panel');
  const title = document.getElementById('modal-title');
  const subtitle = document.getElementById('drawer-subtitle');
  const saveBtn = document.getElementById('save-customer-btn');
  const deleteBtn = document.getElementById('drawer-delete-btn');
  const readonlyNote = document.getElementById('drawer-readonly-note');
  const fields = ['cust-name', 'cust-email', 'cust-phone', 'cust-company', 'cust-status'].map((id) =>
    document.getElementById(id)
  );

  const role = currentUser?.role || 'viewer';
  const canEdit = role === 'admin' || role === 'manager';
  const canDelete = role === 'admin';

  if (customerId) {
    const customer = allCustomers.find((c) => c._id === customerId);
    if (!customer) return;

    document.getElementById('cust-id').value = customer._id;
    document.getElementById('cust-name').value = customer.fullName || '';
    document.getElementById('cust-email').value = customer.email || '';
    document.getElementById('cust-phone').value = customer.phone || '';
    document.getElementById('cust-company').value = customer.company || '';
    document.getElementById('cust-status').value = customer.status || 'active';

    title.textContent = canEdit ? 'Edit Customer' : 'Customer Details';
    subtitle.textContent = canEdit
      ? 'Update customer record or remove it from ClientVault.'
      : 'Read-only preview with server-side PII masking.';
    saveBtn.textContent = 'Update';
    saveBtn.classList.toggle('hidden', !canEdit);
    readonlyNote.classList.toggle('hidden', canEdit);
    fields.forEach((el) => (el.disabled = !canEdit));
    deleteBtn.classList.toggle('hidden', !canDelete);
    deleteBtn.dataset.id = customer._id;
  } else {
    title.textContent = 'Add New Customer';
    subtitle.textContent = 'Create a new record in ClientVault.';
    saveBtn.textContent = 'Add Customer';
    saveBtn.classList.remove('hidden');
    readonlyNote.classList.add('hidden');
    fields.forEach((el) => (el.disabled = false));
    deleteBtn.classList.add('hidden');
    deleteBtn.dataset.id = '';
    document.getElementById('customer-form').reset();
    document.getElementById('cust-id').value = '';
  }

  drawer.classList.remove('hidden');
  requestAnimationFrame(() => {
    backdrop.classList.remove('opacity-0');
    panel.classList.remove('translate-x-full');
  });
}

function closeCustomerModal() {
  const drawer = document.getElementById('customer-drawer');
  const backdrop = document.getElementById('drawer-backdrop');
  const panel = document.getElementById('drawer-panel');
  if (drawer.classList.contains('hidden')) return;

  backdrop.classList.add('opacity-0');
  panel.classList.add('translate-x-full');
  setTimeout(() => drawer.classList.add('hidden'), 220);
}

function openDeleteModal(customerId) {
  const customer = allCustomers.find((c) => c._id === customerId);
  if (!customer) return;
  pendingDeleteId = customerId;
  document.getElementById('delete-message').textContent =
    `Delete "${customer.fullName}"? This action cannot be undone.`;
  document.getElementById('delete-modal').classList.remove('hidden');
}

function closeDeleteModal() {
  pendingDeleteId = null;
  document.getElementById('delete-modal').classList.add('hidden');
}

function exportCustomersCSV() {
  const rows = getFilteredCustomers();
  if (rows.length === 0) {
    showToast('No records to export', 'error');
    return;
  }
  const headers = ['Full Name', 'Email', 'Phone', 'Company', 'Status'];
  const csvLines = [
    headers.join(','),
    ...rows.map((c) =>
      [c.fullName, c.email, c.phone, c.company, c.status]
        .map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`)
        .join(',')
    ),
  ];
  const blob = new Blob([csvLines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'clientvault-customers.csv';
  link.click();
  URL.revokeObjectURL(url);
  showToast('CSV exported');
}

// Auth Events
document.getElementById('toggle-password').addEventListener('click', () => {
  const input = document.getElementById('auth-password');
  input.type = input.type === 'password' ? 'text' : 'password';
});

document.getElementById('auth-toggle-btn').addEventListener('click', () => {
  isRegisterMode = !isRegisterMode;
  document.getElementById('name-field').classList.toggle('hidden', !isRegisterMode);
  document.getElementById('auth-name').required = isRegisterMode;
  document.getElementById('auth-submit').textContent = isRegisterMode ? 'Register' : 'Sign In';
  document.getElementById('auth-toggle-text').textContent = isRegisterMode
    ? 'Already have an account?'
    : "Don't have an account?";
  document.getElementById('auth-toggle-btn').textContent = isRegisterMode ? 'Sign In' : 'Register';
  setAuthPanel();
});

document.getElementById('auth-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const email = document.getElementById('auth-email').value.trim();
  const password = document.getElementById('auth-password').value;
  const name = document.getElementById('auth-name').value.trim();

  try {
    const endpoint = isRegisterMode ? '/auth/register' : '/auth/login';
    const payload = isRegisterMode ? { name, email, password } : { email, password };
    const data = await apiRequest(endpoint, { method: 'POST', body: JSON.stringify(payload) });

    localStorage.setItem('cv_token', data.token);
    currentUser = data.user || data.data;
    showDashboardView();
    await loadCustomers();
    showToast(isRegisterMode ? 'Account created (Viewer role — read-only, masked PII)' : 'Signed in successfully');
  } catch (err) {
    showToast(err.message, 'error');
  }
});

// Dashboard Events
document.getElementById('logout-btn').addEventListener('click', () => {
  localStorage.removeItem('cv_token');
  currentUser = null;
  allCustomers = [];
  closeCustomerModal();
  closeSidebar();
  showAuthView('auth');
  showToast('Logged out');
});

document.getElementById('open-sidebar-btn').addEventListener('click', openSidebar);
document.getElementById('close-sidebar-btn').addEventListener('click', closeSidebar);
document.getElementById('sidebar-backdrop').addEventListener('click', closeSidebar);

document.getElementById('open-add-modal').addEventListener('click', () => openCustomerModal());
document.getElementById('close-drawer-btn').addEventListener('click', closeCustomerModal);
document.getElementById('drawer-backdrop').addEventListener('click', closeCustomerModal);
document.getElementById('cancel-customer-modal').addEventListener('click', closeCustomerModal);
document.getElementById('drawer-delete-btn').addEventListener('click', () => {
  const id = document.getElementById('drawer-delete-btn').dataset.id;
  if (id) openDeleteModal(id);
});
document.getElementById('cancel-delete-btn').addEventListener('click', closeDeleteModal);
document.getElementById('export-csv-btn').addEventListener('click', exportCustomersCSV);
document.getElementById('search-input').addEventListener('input', renderCustomers);
document.getElementById('status-filter').addEventListener('change', renderCustomers);

document.getElementById('search-hint-btn').addEventListener('click', () => {
  switchDashboardTab('customers');
  document.getElementById('search-input').focus();
});

// Keyboard shortcuts: Ctrl/Cmd + K to focus search, Escape to close overlays
document.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
    if (!currentUser) return;
    e.preventDefault();
    switchDashboardTab('customers');
    document.getElementById('search-input').focus();
  } else if (e.key === 'Escape') {
    if (!document.getElementById('delete-modal').classList.contains('hidden')) {
      closeDeleteModal();
    } else if (!document.getElementById('customer-drawer').classList.contains('hidden')) {
      closeCustomerModal();
    } else {
      closeSidebar();
    }
  }
});

document.getElementById('tab-customers').addEventListener('click', () => switchDashboardTab('customers'));
document.getElementById('tab-users').addEventListener('click', async () => {
  switchDashboardTab('users');
  try {
    await loadUsers();
  } catch (err) {
    showToast(err.message, 'error');
  }
});
document.getElementById('tab-audit').addEventListener('click', async () => {
  switchDashboardTab('audit');
  try {
    await loadAuditLogs();
  } catch (err) {
    showToast(err.message, 'error');
  }
});
document.getElementById('refresh-audit-btn').addEventListener('click', async () => {
  try {
    await loadAuditLogs();
    showToast('Audit logs refreshed');
  } catch (err) {
    showToast(err.message, 'error');
  }
});

document.getElementById('customer-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const id = document.getElementById('cust-id').value;
  let phone = document.getElementById('cust-phone').value.trim();
  if (phone && !phone.startsWith('+')) {
    phone = `+91 ${phone}`;
  }

  const payload = {
    fullName: document.getElementById('cust-name').value.trim(),
    email: document.getElementById('cust-email').value.trim(),
    phone,
    company: document.getElementById('cust-company').value.trim(),
    status: document.getElementById('cust-status').value,
  };

  if (payload.phone.startsWith('+91')) {
    const digits = payload.phone.slice(3).replace(/[\s-]/g, '');
    if (!/^[6-9]\d{9}$/.test(digits)) {
      showToast('Indian (+91) phone number must be 10 digits starting with 6-9', 'error');
      return;
    }
  } else if (!ISD_PHONE_REGEX.test(payload.phone)) {
    showToast('Please enter a valid ISD phone number (e.g., +1 4155550199)', 'error');
    return;
  }

  try {
    if (id) {
      await apiRequest(`/customers/${id}`, { method: 'PUT', body: JSON.stringify(payload) });
      showToast('Customer updated');
    } else {
      await apiRequest('/customers', { method: 'POST', body: JSON.stringify(payload) });
      showToast('Customer added');
    }
    closeCustomerModal();
    await loadCustomers();
  } catch (err) {
    showToast(err.message, 'error');
  }
});

document.getElementById('confirm-delete-btn').addEventListener('click', async () => {
  if (!pendingDeleteId) return;
  try {
    await apiRequest(`/customers/${pendingDeleteId}`, { method: 'DELETE' });
    closeDeleteModal();
    closeCustomerModal();
    await loadCustomers();
    showToast('Customer deleted');
  } catch (err) {
    showToast(err.message, 'error');
  }
});

// Restore session on page refresh
(async function init() {
  const token = localStorage.getItem('cv_token');
  if (!token) {
    showAuthView('auth');
    return;
  }
  try {
    const data = await apiRequest('/auth/me');
    currentUser = data.user || data.data || data;
    showDashboardView();
    await loadCustomers();
  } catch {
    localStorage.removeItem('cv_token');
    showAuthView('auth');
  }
})();
