const SUPABASE_URL = 'https://yixpxokoinvmphgvdsee.supabase.co';
const SUPABASE_KEY = 'sb_publishable_NRSui2dyk45AXH5QMQtS7A__vyvrZ5i';

function escapeHtml(value) {
    if (value === null || value === undefined) return '';
    return String(value)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function getFirstProjectDateTimestamp(project) {
    if (!project || !Array.isArray(project.dates) || project.dates.length === 0) return Number.MAX_SAFE_INTEGER;
    const ts = new Date(project.dates[0].date).getTime();
    return Number.isNaN(ts) ? Number.MAX_SAFE_INTEGER : ts;
}

let _supabase = null;
try {
    if (window.supabase && typeof window.supabase.createClient === 'function') {
        _supabase = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, {
            auth: { persistSession: false },
            global: { headers: { 'x-client-info': 'event-kremlin' } }
        });
    }
} catch (e) {
    console.error('Supabase init error', e);
}

document.addEventListener('DOMContentLoaded', () => {
    if (window.lucide) {
        lucide.createIcons();
    }

    if ('Notification' in window && Notification.permission === 'default') {
        Notification.requestPermission().catch(() => {});
    }

    const timeline = document.getElementById('projects-timeline');

    const bottomNavigation = document.getElementById('bottom-navigation');
    const appModalIds = new Set(['details-modal', 'date-modal', 'transport-modal']);

    if (bottomNavigation) {
        const appMain = document.createElement('main');
        appMain.id = 'app-tab-main';
        appMain.className = 'app-tab-main';
        document.body.insertBefore(appMain, bottomNavigation);

        Array.from(document.body.children).forEach((child) => {
            if (child === appMain || child === bottomNavigation || appModalIds.has(child.id)) return;
            appMain.appendChild(child);
        });

        document.body.classList.add('app-tab-view');

        const setAppTab = (tabName) => {
            const allowedTabs = ['projects', 'finance', 'team', 'more'];
            const activeTab = allowedTabs.includes(tabName) ? tabName : 'projects';

            document.body.classList.remove('app-tab-projects', 'app-tab-finance', 'app-tab-team', 'app-tab-more');
            document.body.classList.add(`app-tab-${activeTab}`);

            bottomNavigation.querySelectorAll('[data-app-tab]').forEach((button) => {
                const isActive = button.dataset.appTab === activeTab;
                button.classList.toggle('active', isActive);
                if (isActive) button.setAttribute('aria-current', 'page');
                else button.removeAttribute('aria-current');
            });

            appMain.classList.remove('app-view-enter');
            void appMain.offsetWidth;
            appMain.classList.add('app-view-enter');
            appMain.scrollTo({ top: 0, behavior: 'smooth' });
        };

        bottomNavigation.querySelectorAll('[data-app-tab]').forEach((button) => {
            button.addEventListener('click', () => setAppTab(button.dataset.appTab));
        });

        setAppTab('projects');
    }

    const PREDEFINED_TEAM = [
        'Зломанов Олег Викторович',
        'Дубовой Андрей Николаевич',
        'Дубовой Алексей Николаевич',
        'Смутный Богдан Сергеевич'
    ];

    let activeProjects = [];
    let selectedProjectId = null;
    let isEditMode = false;
    let selectedMonthKey = '';
    let currentDashFilter = 'Все проекты';
    let quickFilter = 'all';
    let projectSearch = '';
    const PROJECT_DRAFT_KEY = 'amProdProjectDraft';

    function showToast(message, actionLabel = '', action = null, duration = 5000) {
        const region = document.getElementById('toast-region');
        if (!region) return;
        const toast = document.createElement('div');
        toast.className = 'toast';
        toast.innerHTML = `<span>${escapeHtml(message)}</span>`;
        if (actionLabel && action) {
            const button = document.createElement('button');
            button.type = 'button';
            button.textContent = actionLabel;
            button.addEventListener('click', () => {
                action();
                toast.remove();
            });
            toast.appendChild(button);
        }
        region.appendChild(toast);
        window.setTimeout(() => toast.remove(), duration);
    }

    function askConfirm({ title = 'Подтверждение', message = '', actionLabel = 'Продолжить', danger = false, onConfirm = () => {} }) {
        const modalConfirm = document.getElementById('confirm-modal');
        const titleEl = document.getElementById('confirm-title');
        const messageEl = document.getElementById('confirm-message');
        const actionBtn = document.getElementById('confirm-action');
        const cancelBtn = document.getElementById('confirm-cancel');
        if (!modalConfirm || !titleEl || !messageEl || !actionBtn || !cancelBtn) {
            if (window.confirm(message)) onConfirm();
            return;
        }
        titleEl.textContent = title;
        messageEl.textContent = message;
        actionBtn.textContent = actionLabel;
        actionBtn.className = danger
            ? 'py-3 rounded-2xl bg-gradient-to-r from-red-600 to-rose-600 text-white text-xs font-bold'
            : 'py-3 rounded-2xl bg-gradient-to-r from-sky-600 to-purple-600 text-white text-xs font-bold glow-purple';
        modalConfirm.classList.remove('hidden');
        modalConfirm.classList.add('flex');
        const close = () => {
            modalConfirm.classList.remove('flex');
            modalConfirm.classList.add('hidden');
        };
        const confirmHandler = () => {
            close();
            actionBtn.removeEventListener('click', confirmHandler);
            cancelBtn.removeEventListener('click', close);
            onConfirm();
        };
        actionBtn.addEventListener('click', confirmHandler);
        cancelBtn.addEventListener('click', close, { once: true });
    }

    const updateAppBtn = document.getElementById('update-app-btn');
    if (updateAppBtn) {
        updateAppBtn.addEventListener('click', async () => {
            const icon = document.getElementById('sync-icon');
            if (icon) {
                icon.classList.add('animate-spin', 'text-sky-400');
            }
            try {
                if ('serviceWorker' in navigator) {
                    const registrations = await navigator.serviceWorker.getRegistrations();
                    for (const registration of registrations) {
                        await registration.update();
                    }
                }
                if ('caches' in window) {
                    const cacheNames = await caches.keys();
                    await Promise.all(cacheNames.map((name) => caches.delete(name)));
                }
            } catch (err) {
                console.error('App update error', err);
            } finally {
                setTimeout(() => {
                    window.location.reload();
                }, 800);
            }
        });
    }

    const modal = document.getElementById('date-modal');
    const dynamicDatesList = document.getElementById('dynamic-dates-list');
    const teamSelectionList = document.getElementById('team-selection-list');

    const titleInput = document.getElementById('new-project-title');
    const contractorInput = document.getElementById('new-project-contractor');
    const addressInput = document.getElementById('new-project-address');
    const metroInput = document.getElementById('new-project-metro');
    const costInput = document.getElementById('new-project-cost');
    const methodInput = document.getElementById('new-project-method');
    const statusInput = document.getElementById('new-project-status');
    const modalTitle = document.getElementById('modal-title');

    const dashTotal = document.getElementById('dash-total');
    const dashPaid = document.getElementById('dash-paid');
    const dashPending = document.getElementById('dash-pending');

    const dropdownBtn = document.getElementById('custom-dropdown-btn');
    const dropdownMenu = document.getElementById('custom-dropdown-menu');
    const currentFilterText = document.getElementById('current-filter-text');
    const dropdownArrow = document.getElementById('dropdown-arrow');

    const savedData = localStorage.getItem('amProdData');
    if (savedData) {
        try {
            const parsed = JSON.parse(savedData);
            if (Array.isArray(parsed)) {
                activeProjects = parsed;
                activeProjects.sort((a, b) => getFirstProjectDateTimestamp(a) - getFirstProjectDateTimestamp(b));
                const initialSelection = getDefaultProjectSelection(activeProjects);
                if (initialSelection) {
                    selectedProjectId = initialSelection.project.id;
                    selectedMonthKey = getProjectMonthKey(initialSelection.project, initialSelection.date);
                }
            }
        } catch (e) {
            console.error('LocalStorage parse error', e);
        }
    }

    renderDashboardFilters();
    renderTimeline();
    renderUpcomingProjects();
    if (selectedProjectId) updateContentArea();
    updateDashboard();
    scheduleProjectReminders();

    // Экспорт (скачать базу проектов в JSON)
    const exportBtn = document.getElementById('export-backup-btn');
    if (exportBtn) {
        exportBtn.addEventListener('click', () => {
            if (activeProjects.length === 0) {
                alert('Нет проектов для экспорта!');
                return;
            }
            const dataStr = 'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(activeProjects, null, 2));
            const downloadAnchor = document.createElement('a');
            downloadAnchor.setAttribute('href', dataStr);
            downloadAnchor.setAttribute('download', `event_kremlin_backup_${new Date().toISOString().slice(0, 10)}.json`);
            document.body.appendChild(downloadAnchor);
            downloadAnchor.click();
            downloadAnchor.remove();
        });
    }

    // Пересылка базы через системное меню «Поделиться»
    const shareBackupBtn = document.getElementById('share-backup-btn');
    if (shareBackupBtn) {
        shareBackupBtn.addEventListener('click', async () => {
            if (activeProjects.length === 0) {
                alert('Нет проектов для пересылки!');
                return;
            }
            const jsonString = JSON.stringify(activeProjects, null, 2);
            const fileName = `event_kremlin_backup_${new Date().toISOString().slice(0, 10)}.json`;
            const blob = new Blob([jsonString], { type: 'application/json' });
            const file = typeof File !== 'undefined' ? new File([blob], fileName, { type: 'application/json' }) : null;

            if (file && navigator.canShare && navigator.canShare({ files: [file] })) {
                try {
                    await navigator.share({
                        title: 'Резервная копия Event Kremlin',
                        text: 'Актуальная база данных проектов',
                        files: [file]
                    });
                } catch (err) {
                    if (err.name !== 'AbortError') console.error(err);
                }
            } else {
                const dataStr = 'data:text/json;charset=utf-8,' + encodeURIComponent(jsonString);
                const downloadAnchor = document.createElement('a');
                downloadAnchor.setAttribute('href', dataStr);
                downloadAnchor.setAttribute('download', fileName);
                document.body.appendChild(downloadAnchor);
                downloadAnchor.click();
                downloadAnchor.remove();
            }
        });
    }

    // Импорт (загрузить базу проектов из JSON)
    const importInput = document.getElementById('import-backup-input');
    if (importInput) {
        importInput.addEventListener('change', (e) => {
            const file = e.target.files[0];
            if (!file) return;
            const originalFile = file;
            const reader = new FileReader();
            reader.onload = async (event) => {
                let importedProjects;
                try {
                    importedProjects = JSON.parse(event.target.result);
                    if (!Array.isArray(importedProjects)) throw new Error('invalid');
                } catch (err) {
                    showToast('Ошибка: файл резервной копии повреждён');
                    e.target.value = '';
                    return;
                }
                askConfirm({
                    title: 'Загрузить резервную копию?',
                    message: `Файл «${originalFile.name}» заменит текущую базу. Рекомендуется сначала скачать резервную копию.`,
                    actionLabel: 'Загрузить',
                    danger: true,
                    onConfirm: async () => {
                        activeProjects = importedProjects.filter((p) => p && typeof p === 'object');
                        activeProjects.sort((a, b) => getFirstProjectDateTimestamp(a) - getFirstProjectDateTimestamp(b));
                        selectedProjectId = activeProjects.length > 0 ? activeProjects[0].id : null;

                        localStorage.setItem('amProdData', JSON.stringify(activeProjects));
                        if (_supabase) {
                            for (const proj of activeProjects) {
                                if (proj.id) await _supabase.from('am_projects').upsert({ id: proj.id, project_data: proj });
                            }
                        }
                        renderDashboardFilters();
                        renderTimeline();
                        renderUpcomingProjects();
                        if (selectedProjectId) updateContentArea();
                        updateDashboard();
                        scheduleProjectReminders();
                        showToast(`Загружено проектов: ${activeProjects.length}`);
                        e.target.value = '';
                    }
                });
            };
            reader.readAsText(file);
            e.target.value = '';
        });
    }

    // Кнопка отправки общей сводки по всем проектам в виде ФИНАНСОВОГО ЧЕКА
    const shareAllBtn = document.getElementById('share-all-projects-btn');
    if (shareAllBtn) {
        shareAllBtn.addEventListener('click', async () => {
            if (activeProjects.length === 0) {
                alert('Нет активных проектов для отправки!');
                return;
            }

            let totalAllSum = 0;
            let totalAllFot = 0;
            const currentDate = new Intl.DateTimeFormat('ru-RU', {
                day: '2-digit',
                month: '2-digit',
                year: 'numeric'
            }).format(new Date());

            let summaryText = `       🏛️ EVENT KREMLIN 🏛️       \n`;
            summaryText += `     PROD / TECHNICAL DEPARTMENT     \n`;
            summaryText += `═════════════════════════════\n`;
            summaryText += `📄 ФИНАНСОВЫЙ ЧЕК • СВОДКА \n`;
            summaryText += `📅 Дата формирования: ${currentDate}\n`;
            summaryText += `═════════════════════════════\n\n`;

            activeProjects.forEach((proj, idx) => {
                summaryText += `${idx + 1}️⃣ ПРОЕКТ: ${proj.title || 'Без названия'}\n`;
                if (proj.contractor) summaryText += ` 🏢 Контрагент: ${proj.contractor}\n`;
                if (proj.address) summaryText += ` 📍 Площадка: ${proj.address}\n`;

                if (Array.isArray(proj.dates) && proj.dates.length > 0) {
                    const dateStrs = proj.dates.map((d) => {
                        const dt = new Date(d.date);
                        const formatted = Number.isNaN(dt.getTime())
                            ? d.date
                            : new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'short' }).format(dt);
                        return `${formatted} (${d.start || '09:00'} - ${d.end || '23:00'})`;
                    });
                    summaryText += ` 📅 ${dateStrs.join(', ')}\n`;
                }

                if (Array.isArray(proj.team) && proj.team.length > 0) {
                    summaryText += ` 👥 Команда:\n`;
                    proj.team.forEach((m) => {
                        const fee = Number(m.fee) || 0;
                        summaryText += `  • ${m.name} — ${fee.toLocaleString('ru-RU')} ₽\n`;
                        totalAllFot += fee;
                    });
                }

                const projCost = Number(proj.cost) || 0;
                summaryText += ` 💳 Смета проекта: ${projCost.toLocaleString('ru-RU')} ₽\n`;
                summaryText += ` 📌 Статус: ${proj.isPaid ? '✅ Оплачено' : '⏳ Ожидается'}\n`;
                summaryText += `\n─────────────────────────────\n\n`;

                totalAllSum += projCost;
            });

            summaryText += `═════════════════════════════\n`;
            summaryText += `💎 ИТОГО ПО СМЕТАМ:   ${totalAllSum.toLocaleString('ru-RU')} ₽\n`;
            summaryText += `👥 ОБЩИЙ ФОТ КОМАНДЫ: ${totalAllFot.toLocaleString('ru-RU')} ₽\n`;
            summaryText += `═════════════════════════════\n`;
            summaryText += `          КОНЕЦ ЧЕКА          `;

            if (navigator.share) {
                try {
                    await navigator.share({ title: 'Финансовый чек • Сводка проектов', text: summaryText });
                } catch (err) {
                    if (err.name !== 'AbortError') console.error(err);
                }
            } else if (navigator.clipboard) {
                navigator.clipboard.writeText(summaryText);
                alert('Сводка в виде чека скопирована в буфер обмена!');
            }
        });
    }

    function scheduleProjectReminders() {
        if (!('Notification' in window) || Notification.permission !== 'granted') return;
        const now = Date.now();
        activeProjects.forEach((project) => {
            if (!Array.isArray(project.dates) || project.dates.length === 0) return;
            const eventDate = new Date(project.dates[0].date);
            if (Number.isNaN(eventDate.getTime())) return;
            const reminderTime = eventDate.getTime() - 24 * 60 * 60 * 1000;
            const timeDiff = reminderTime - now;
            if (timeDiff > 0 && timeDiff < 30 * 24 * 60 * 60 * 1000) {
                setTimeout(() => {
                    new Notification('📅 Напоминание о проекте', {
                        body: `Завтра (${new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long' }).format(eventDate)}) состоится проект: "${project.title || 'Проект'}"`,
                        icon: './icon.jpg'
                    });
                }, timeDiff);
            }
        });
    }

    document.querySelectorAll('.venue-tag').forEach((btn) => {
        btn.addEventListener('click', () => {
            const addr = btn.getAttribute('data-address');
            const metro = btn.getAttribute('data-metro');
            if (addressInput && addr) addressInput.value = addr;
            if (metroInput && metro) metroInput.value = metro;
            btn.classList.add('bg-sky-600', 'text-white');
            setTimeout(() => {
                btn.classList.remove('bg-sky-600', 'text-white');
            }, 300);
        });
    });

    let cloudFetchInProgress = false;
    let cloudPollingInterval = null;

    function enableCloudPolling() {
        if (cloudPollingInterval !== null) return;
        console.warn('Supabase Realtime unavailable; switching to periodic cloud sync.');
        cloudPollingInterval = window.setInterval(() => {
            if (document.visibilityState === 'visible' && navigator.onLine) fetchFromCloud();
        }, 30000);
        window.addEventListener('online', fetchFromCloud);
        document.addEventListener('visibilitychange', () => {
            if (document.visibilityState === 'visible' && navigator.onLine) fetchFromCloud();
        });
    }

    async function fetchFromCloud() {
        if (!_supabase || !navigator.onLine || cloudFetchInProgress) return;
        cloudFetchInProgress = true;
        try {
            const { data, error } = await _supabase.from('am_projects').select('*');
            if (error) throw error;
            if (data && data.length > 0) {
                activeProjects = data
                    .map((d) => d.project_data)
                    .filter((p) => p && typeof p === 'object');
                activeProjects.sort((a, b) => getFirstProjectDateTimestamp(a) - getFirstProjectDateTimestamp(b));
                if (activeProjects.length > 0 && !activeProjects.some((p) => p.id === selectedProjectId)) {
                    const initialSelection = getDefaultProjectSelection(activeProjects);
                    selectedProjectId = initialSelection?.project.id || null;
                    selectedMonthKey = initialSelection
                        ? getProjectMonthKey(initialSelection.project, initialSelection.date)
                        : '';
                }
                localStorage.setItem('amProdData', JSON.stringify(activeProjects));
                renderDashboardFilters();
                renderTimeline();
                renderUpcomingProjects();
                if (selectedProjectId) updateContentArea();
                updateDashboard();
                scheduleProjectReminders();
            }
        } catch (e) {
            console.error('Cloud fetch error', e);
        } finally {
            cloudFetchInProgress = false;
        }
    }
    setTimeout(fetchFromCloud, 1000);

    if (_supabase) {
        let realtimeChannel = null;
        try {
            realtimeChannel = _supabase
                .channel('public:am_projects')
                .on('postgres_changes', { event: '*', schema: 'public', table: 'am_projects' }, () => {
                    fetchFromCloud();
                })
                .subscribe((status, error) => {
                    if (['CHANNEL_ERROR', 'TIMED_OUT', 'CLOSED'].includes(status)) {
                        realtimeChannel.unsubscribe();
                        enableCloudPolling();
                        if (error) console.warn('Supabase Realtime connection failed; polling will keep cloud data updated.', error);
                    }
                });
        } catch (e) {
            console.error('Realtime subscribe error', e);
            enableCloudPolling();
        }
    }

    async function syncData(projectToUpsert = null, idToDelete = null) {
        localStorage.setItem('amProdData', JSON.stringify(activeProjects));
        const syncStatus = document.getElementById('sync-status');
        const syncStatusText = document.getElementById('sync-status-text');
        const syncStatusTime = document.getElementById('sync-status-time');
        if (syncStatus) syncStatus.classList.remove('hidden');
        if (syncStatus) syncStatus.classList.add('flex');
        if (syncStatusText) syncStatusText.textContent = _supabase ? 'Сохранение в облако...' : 'Данные сохранены локально';
        if (syncStatusTime) syncStatusTime.textContent = new Intl.DateTimeFormat('ru-RU', { hour: '2-digit', minute: '2-digit' }).format(new Date());
        renderDashboardFilters();
        updateDashboard();
        scheduleProjectReminders();
        if (!_supabase) return;
        try {
            if (idToDelete) {
                const { error } = await _supabase.from('am_projects').delete().eq('id', idToDelete);
                if (error) throw error;
            }
            if (projectToUpsert) {
                const { error } = await _supabase.from('am_projects').upsert({ id: projectToUpsert.id, project_data: projectToUpsert });
                if (error) throw error;
            }
            if (syncStatusText) syncStatusText.textContent = 'Синхронизация завершена';
        } catch (e) {
            console.error('Sync error', e);
            if (syncStatusText) syncStatusText.textContent = 'Локально сохранено • нет связи';
        }
    }

    if (dropdownBtn && dropdownMenu && dropdownArrow) {
        dropdownBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            dropdownMenu.classList.toggle('hidden');
            dropdownArrow.classList.toggle('rotate-180');
        });

        document.addEventListener('click', () => {
            dropdownMenu.classList.add('hidden');
            dropdownArrow.classList.remove('rotate-180');
        });
    }

    function renderDashboardFilters() {
        if (!dropdownMenu || !currentFilterText) return;
        dropdownMenu.innerHTML = '';
        const filters = ['Все проекты', 'Весь ФОТ', ...PREDEFINED_TEAM];
        activeProjects.forEach((p) => {
            if (Array.isArray(p.team)) {
                p.team.forEach((m) => {
                    if (m && m.name && !filters.includes(m.name)) filters.push(m.name);
                });
            }
        });

        filters.forEach((f) => {
            const item = document.createElement('div');
            const isSelected = currentDashFilter === f;
            item.className = `px-4 py-3 rounded-xl text-xs font-bold cursor-pointer transition-colors flex items-center justify-between ${isSelected ? 'bg-sky-600/30 text-sky-400' : 'text-gray-300 hover:bg-gray-800'}`;
            item.innerHTML = `<span>${escapeHtml(f)}</span> ${isSelected ? '<i data-lucide="check" class="w-4 h-4"></i>' : ''}`;
            item.addEventListener('click', () => {
                currentDashFilter = f;
                currentFilterText.textContent = f;
                dropdownMenu.classList.add('hidden');
                if (dropdownArrow) dropdownArrow.classList.remove('rotate-180');
                updateDashboard();
                renderDashboardFilters();
            });
            dropdownMenu.appendChild(item);
        });
        if (window.lucide) lucide.createIcons({ root: dropdownMenu });
        currentFilterText.textContent = currentDashFilter;
    }

    function updateDashboard() {
        let total = 0;
        let paid = 0;
        let pending = 0;

        activeProjects.forEach((p) => {
            const team = Array.isArray(p.team) ? p.team : [];
            const cost = Number(p.cost) || 0;

            if (currentDashFilter === 'Все проекты') {
                total += cost;
                if (p.isPaid) paid += cost;
                else pending += cost;
            } else if (currentDashFilter === 'Весь ФОТ') {
                const projectFot = team.reduce((acc, m) => acc + (Number(m.fee) || 0), 0);
                total += projectFot;
                if (p.isPaid) paid += projectFot;
                else pending += projectFot;
            } else {
                const member = team.find((m) => m.name === currentDashFilter);
                if (member) {
                    const fee = Number(member.fee) || 0;
                    total += fee;
                    if (p.isPaid) paid += fee;
                    else pending += fee;
                }
            }
        });

        if (dashTotal) dashTotal.textContent = `${total.toLocaleString('ru-RU')} ₽`;
        if (dashPaid) dashPaid.textContent = `${paid.toLocaleString('ru-RU')} ₽`;
        if (dashPending) dashPending.textContent = `${pending.toLocaleString('ru-RU')} ₽`;
    }

    function getProjectStatus(project) {
        return project?.status || 'preparation';
    }

    function getStatusLabel(status) {
        return {
            preparation: 'Подготовка',
            in_progress: 'В работе',
            completed: 'Завершён',
            cancelled: 'Отменён'
        }[status] || 'Подготовка';
    }

    function projectMatchesSearch(project) {
        if (!projectSearch) return true;
        const teamNames = Array.isArray(project.team) ? project.team.map((member) => member.name).join(' ') : '';
        const haystack = `${project.title || ''} ${project.contractor || ''} ${project.address || ''} ${project.metro || ''} ${teamNames}`.toLowerCase();
        return haystack.includes(projectSearch);
    }

    function getProjectEndTimestamp(project) {
        if (!Array.isArray(project.dates) || project.dates.length === 0) return Number.MAX_SAFE_INTEGER;
        const lastDate = project.dates[project.dates.length - 1]?.date;
        const ts = new Date(lastDate).getTime();
        return Number.isNaN(ts) ? Number.MAX_SAFE_INTEGER : ts;
    }

    function getUpcomingProjectDate(project) {
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        return (Array.isArray(project.dates) ? project.dates : [])
            .map((item) => {
                const date = new Date(item?.date);
                if (Number.isNaN(date.getTime())) return null;
                date.setHours(0, 0, 0, 0);
                return { value: item.date, timestamp: date.getTime() };
            })
            .filter((item) => item && item.timestamp >= today.getTime())
            .sort((a, b) => a.timestamp - b.timestamp)[0]?.value || '';
    }

    function findNearestUpcomingProject(projects) {
        return projects
            .map((project) => ({ project, date: getUpcomingProjectDate(project) }))
            .filter(({ project, date }) => date && getStatusLabel(getProjectStatus(project)) !== 'Отменён')
            .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime())[0] || null;
    }

    function getDefaultProjectSelection(projects) {
        const nearestProject = findNearestUpcomingProject(projects);
        const project = nearestProject?.project || projects[0] || null;
        return project ? { project, date: nearestProject?.date || '' } : null;
    }

    function projectMatchesQuickFilter(project) {
        if (quickFilter === 'paid') return Boolean(project.isPaid);
        if (quickFilter === 'unpaid') return !project.isPaid;
        if (quickFilter === 'today' || quickFilter === 'week') {
            const now = new Date();
            now.setHours(0, 0, 0, 0);
            const dates = Array.isArray(project.dates) ? project.dates : [];
            return dates.some((item) => {
                const date = new Date(item.date);
                if (Number.isNaN(date.getTime())) return false;
                date.setHours(0, 0, 0, 0);
                if (quickFilter === 'today') return date.getTime() === now.getTime();
                const diff = date.getTime() - now.getTime();
                return diff >= 0 && diff <= 7 * 24 * 60 * 60 * 1000;
            });
        }
        return true;
    }

    function renderUpcomingProjects() {
        const container = document.getElementById('upcoming-projects');
        const section = document.getElementById('upcoming-view');
        if (!container || !section) return;
        const now = new Date();
        now.setHours(0, 0, 0, 0);
        const upcoming = activeProjects
            .filter((project) => projectMatchesSearch(project) && projectMatchesQuickFilter(project) && getStatusLabel(getProjectStatus(project)) !== 'Отменён')
            .filter((project) => getProjectEndTimestamp(project) >= now.getTime())
            .sort((a, b) => {
                const dateA = getUpcomingProjectDate(a);
                const dateB = getUpcomingProjectDate(b);
                const timestampA = dateA ? new Date(dateA).getTime() : getProjectEndTimestamp(a);
                const timestampB = dateB ? new Date(dateB).getTime() : getProjectEndTimestamp(b);
                return timestampA - timestampB;
            })
            .slice(0, 8);
        container.innerHTML = '';
        if (upcoming.length === 0) {
            section.classList.add('hidden');
            return;
        }
        section.classList.remove('hidden');
        upcoming.forEach((project) => {
            const projectDate = getUpcomingProjectDate(project) || project.dates?.[0]?.date;
            const date = new Date(projectDate);
            const dateLabel = Number.isNaN(date.getTime())
                ? 'Дата не указана'
                : new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'short' }).format(date);
            const card = document.createElement('button');
            card.type = 'button';
            card.className = `upcoming-card status-${getProjectStatus(project)}`;
            card.innerHTML = `
                <div class="flex items-center justify-between gap-2 mb-1">
                    <span class="text-[10px] text-sky-400 font-black">${escapeHtml(dateLabel)}</span>
                    <span class="text-[9px] ${project.isPaid ? 'text-green-400' : 'text-yellow-400'} font-bold">${project.isPaid ? 'Оплачено' : 'Остаток'}</span>
                </div>
                <div class="text-xs text-white font-bold truncate">${escapeHtml(project.title || 'Без названия')}</div>
                <div class="text-[9px] text-gray-500 mt-1 truncate">${escapeHtml(getStatusLabel(getProjectStatus(project)))}</div>`;
            card.addEventListener('click', () => {
                selectedProjectId = project.id;
                selectedMonthKey = getProjectMonthKey(project, projectDate);
                renderTimeline();
                renderUpcomingProjects();
                updateContentArea();
            });
            container.appendChild(card);
        });
    }

    const projectSearchInput = document.getElementById('project-search');
    const clearProjectSearchBtn = document.getElementById('clear-project-search');
    if (projectSearchInput) {
        projectSearchInput.addEventListener('input', () => {
            projectSearch = projectSearchInput.value.trim().toLowerCase();
            if (clearProjectSearchBtn) clearProjectSearchBtn.classList.toggle('hidden', !projectSearch);
            renderTimeline();
            renderUpcomingProjects();
        });
    }
    if (clearProjectSearchBtn) {
        clearProjectSearchBtn.addEventListener('click', () => {
            if (projectSearchInput) projectSearchInput.value = '';
            projectSearch = '';
            clearProjectSearchBtn.classList.add('hidden');
            renderTimeline();
            renderUpcomingProjects();
        });
    }
    document.querySelectorAll('.quick-filter').forEach((button) => {
        button.addEventListener('click', () => {
            quickFilter = button.dataset.filter || 'all';
            document.querySelectorAll('.quick-filter').forEach((item) => item.classList.toggle('active', item === button));
            renderTimeline();
            renderUpcomingProjects();
        });
    });
    const quickFilterViewport = document.getElementById('quick-filter-viewport');
    const quickFilters = document.getElementById('quick-filters');
    if (quickFilterViewport && quickFilters) {
        const updateQuickFilterHint = () => {
            const canScroll = quickFilters.scrollWidth > quickFilters.clientWidth + 2;
            const atEnd = quickFilters.scrollLeft + quickFilters.clientWidth >= quickFilters.scrollWidth - 2;
            quickFilterViewport.classList.toggle('has-more-filters', canScroll && !atEnd);
        };
        quickFilters.addEventListener('scroll', updateQuickFilterHint, { passive: true });
        window.addEventListener('resize', updateQuickFilterHint);
        updateQuickFilterHint();
    }

    const openModal = (editMode = false) => {
        isEditMode = editMode;
        if (modalTitle) modalTitle.textContent = editMode ? 'Изменить проект' : 'Новый проект';
        if (modal) {
            modal.classList.remove('hidden');
            modal.classList.add('flex');
        }
        if (!editMode) {
            const saveDraft = () => {
                const draft = {
                    title: titleInput?.value || '',
                    contractor: contractorInput?.value || '',
                    address: addressInput?.value || '',
                    metro: metroInput?.value || '',
                    cost: costInput?.value || '',
                    method: methodInput?.value || '',
                    status: statusInput?.value || 'preparation'
                };
                localStorage.setItem(PROJECT_DRAFT_KEY, JSON.stringify(draft));
            };
            [titleInput, contractorInput, addressInput, metroInput, costInput, methodInput, statusInput].forEach((input) => {
                if (input) input.removeAttribute('data-draft-listener');
            });
            [titleInput, contractorInput, addressInput, metroInput, costInput, methodInput, statusInput].forEach((input) => {
                if (input) input.addEventListener('input', saveDraft);
            });
        }
    };

    const closeModal = () => {
        if (modal) {
            modal.classList.remove('flex');
            modal.classList.add('hidden');
        }
    };

    const addDateBtn = document.getElementById('add-date-btn');
    if (addDateBtn) {
        addDateBtn.addEventListener('click', () => {
            titleInput.value = '';
            contractorInput.value = '';
            addressInput.value = '';
            metroInput.value = '';
            costInput.value = '15000';
            methodInput.value = 'Наличные';
            if (statusInput) statusInput.value = 'preparation';
            dynamicDatesList.innerHTML = '';
            addDateRow('', '09:00', '23:00');
            renderTeamSelection([]);
            try {
                const draft = JSON.parse(localStorage.getItem(PROJECT_DRAFT_KEY) || 'null');
                if (draft) {
                    titleInput.value = draft.title || '';
                    contractorInput.value = draft.contractor || '';
                    addressInput.value = draft.address || '';
                    metroInput.value = draft.metro || '';
                    costInput.value = draft.cost || '15000';
                    methodInput.value = draft.method || 'Наличные';
                    if (statusInput) statusInput.value = draft.status || 'preparation';
                    showToast('Черновик проекта восстановлен');
                }
            } catch (e) {}
            openModal(false);
        });
    }

    const cancelDateBtn = document.getElementById('cancel-date');
    if (cancelDateBtn) {
        cancelDateBtn.addEventListener('click', closeModal);
    }

    const detailsModal = document.getElementById('details-modal');
    const openDetailsBtn = document.getElementById('open-details-modal-btn');
    if (openDetailsBtn && detailsModal) {
        openDetailsBtn.addEventListener('click', () => {
            const project = activeProjects.find((p) => p.id === selectedProjectId);
            if (project) {
                const detailsTitle = document.getElementById('details-modal-title');
                if (detailsTitle) detailsTitle.textContent = project.title || 'Детали проекта';
                renderCheckinSection(project);
                renderTransportSection(project);
            }
            detailsModal.classList.remove('hidden');
            detailsModal.classList.add('flex');
        });
    }

    const closeDetailsBtn = document.getElementById('close-details-modal');
    if (closeDetailsBtn && detailsModal) {
        closeDetailsBtn.addEventListener('click', () => {
            detailsModal.classList.remove('flex');
            detailsModal.classList.add('hidden');
        });
    }

    const getLocationBtn = document.getElementById('get-location-btn');
    if (getLocationBtn) {
        getLocationBtn.addEventListener('click', () => {
            const originalHtml = getLocationBtn.innerHTML;
            getLocationBtn.disabled = true;
            getLocationBtn.innerHTML = `<i data-lucide="loader-2" class="w-5 h-5 animate-spin"></i>`;
            if (window.lucide) lucide.createIcons({ root: getLocationBtn });

            const restoreBtn = () => {
                getLocationBtn.disabled = false;
                getLocationBtn.innerHTML = originalHtml;
                if (window.lucide) lucide.createIcons({ root: getLocationBtn });
            };

            if (navigator.geolocation) {
                navigator.geolocation.getCurrentPosition(
                    async (pos) => {
                        try {
                            const res = await fetch(
                                `https://nominatim.openstreetmap.org/reverse?lat=${pos.coords.latitude}&lon=${pos.coords.longitude}&format=json&accept-language=ru`
                            );
                            const data = await res.json();
                            if (data && data.address && addressInput) {
                                addressInput.value = `${data.address.city || data.address.town || ''}, ${data.address.road || ''} ${data.address.house_number || ''}`.trim();
                            }
                        } catch (e) {
                            alert('Не удалось получить адрес');
                        } finally {
                            restoreBtn();
                        }
                    },
                    () => {
                        alert('Доступ к геолокации запрещен');
                        restoreBtn();
                    }
                );
            } else {
                restoreBtn();
            }
        });
    }

    function addDateRow(dateVal = '', startVal = '09:00', endVal = '23:00') {
        if (!dynamicDatesList) return;
        const row = document.createElement('div');
        row.className = 'date-row flex gap-1 items-center';
        row.innerHTML = `
            <input type="date" class="row-date w-[43%] bg-gray-950 text-white text-xs rounded-xl p-2 outline-none border border-gray-700" style="color-scheme: dark;" value="${escapeHtml(dateVal)}" required>
            <input type="time" class="row-start w-[23%] bg-gray-950 text-sky-300 text-xs rounded-xl p-2 outline-none border border-sky-500/50" style="color-scheme: dark;" value="${escapeHtml(startVal)}">
            <span class="text-sky-400 text-xs font-bold">-</span>
            <input type="time" class="row-end w-[23%] bg-gray-950 text-sky-300 text-xs rounded-xl p-2 outline-none border border-sky-500/50" style="color-scheme: dark;" value="${escapeHtml(endVal)}">
            <button type="button" class="remove-row-btn w-[11%] text-red-500/80 hover:text-red-400 p-1 flex justify-center"><i data-lucide="x-circle" class="w-4 h-4"></i></button>
        `;
        dynamicDatesList.appendChild(row);
        if (window.lucide) lucide.createIcons({ root: row });
        row.querySelector('.remove-row-btn').addEventListener('click', () => {
            if (dynamicDatesList.children.length > 1) row.remove();
            else alert('Минимум один день!');
        });
    }

    const addDynamicDateBtn = document.getElementById('add-dynamic-date-btn');
    if (addDynamicDateBtn) {
        addDynamicDateBtn.addEventListener('click', () => addDateRow('', '09:00', '23:00'));
    }

    function renderTeamSelection(existingTeam = []) {
        if (!teamSelectionList) return;
        const safeTeam = Array.isArray(existingTeam) ? existingTeam : [];
        teamSelectionList.innerHTML = '';
        PREDEFINED_TEAM.forEach((name) => {
            const memberData = safeTeam.find((m) => m.name === name) || { fee: 15000 };
            const isChecked = !!safeTeam.find((m) => m.name === name);
            addTeamMemberRow(name, memberData.fee, isChecked, true);
        });
        safeTeam.forEach((member) => {
            if (!PREDEFINED_TEAM.includes(member.name)) addTeamMemberRow(member.name, member.fee, true, false);
        });
        calcTeamTotal();
    }

    function addTeamMemberRow(name = '', fee = 15000, isChecked = false, isPredefined = false) {
        if (!teamSelectionList) return;
        const row = document.createElement('div');
        row.className = 'custom-team-row flex justify-between items-center bg-gray-950 p-2 rounded-xl border border-gray-700/80 gap-2';
        const safeFee = fee !== '' && fee !== undefined ? Number(fee) : 15000;

        if (isPredefined) {
            row.innerHTML = `
                <label class="flex items-center gap-2 flex-1 cursor-pointer min-w-0 pr-2">
                    <input type="checkbox" class="team-checkbox shrink-0" value="${escapeHtml(name)}" ${isChecked ? 'checked' : ''}>
                    <span class="text-[11px] text-gray-300 font-medium truncate">${escapeHtml(name)}</span>
                </label>
                <input type="number" class="team-fee w-20 shrink-0 bg-gray-900 text-white text-xs rounded-xl p-1.5 outline-none border border-gray-600 focus:border-sky-500 text-right ${isChecked ? '' : 'opacity-30'}" value="${safeFee}" ${isChecked ? '' : 'disabled'}>`;
        } else {
            row.innerHTML = `
                <input type="checkbox" class="team-checkbox shrink-0 hidden" value="custom" checked>
                <input type="text" class="custom-team-name flex-1 bg-gray-900 text-white text-[11px] rounded-xl p-1.5 outline-none border border-gray-600 focus:border-purple-500" placeholder="ФИО или Роль" value="${escapeHtml(name)}">
                <input type="number" class="team-fee w-20 shrink-0 bg-gray-900 text-white text-xs rounded-xl p-1.5 outline-none border border-gray-600 focus:border-purple-500 text-right" value="${safeFee}">
                <button type="button" class="remove-custom-member text-red-500/80 hover:text-red-400 p-1 flex justify-center w-6 shrink-0"><i data-lucide="x" class="w-4 h-4"></i></button>`;
        }

        const checkbox = row.querySelector('.team-checkbox');
        const feeInput = row.querySelector('.team-fee');
        const removeBtn = row.querySelector('.remove-custom-member');

        if (removeBtn) {
            removeBtn.addEventListener('click', () => {
                row.remove();
                calcTeamTotal();
            });
        }

        if (checkbox && isPredefined) {
            checkbox.addEventListener('change', (e) => {
                if (e.target.checked) {
                    feeInput.disabled = false;
                    feeInput.classList.remove('opacity-30');
                    if (!feeInput.value) feeInput.value = 15000;
                    feeInput.focus();
                } else {
                    feeInput.disabled = true;
                    feeInput.classList.add('opacity-30');
                    feeInput.value = '';
                }
                calcTeamTotal();
            });
        }
        if (feeInput) feeInput.addEventListener('input', calcTeamTotal);
        teamSelectionList.appendChild(row);
        if (window.lucide) lucide.createIcons({ root: row });
    }

    const addCustomMemberBtn = document.getElementById('add-custom-member-btn');
    if (addCustomMemberBtn) {
        addCustomMemberBtn.addEventListener('click', () => addTeamMemberRow('', 15000, true, false));
    }

    function calcTeamTotal() {
        let total = 0;
        document.querySelectorAll('.custom-team-row').forEach((row) => {
            const checkbox = row.querySelector('.team-checkbox');
            const feeInput = row.querySelector('.team-fee');
            if (checkbox && checkbox.checked && feeInput && feeInput.value) total += Number(feeInput.value) || 0;
        });
        const fotTotalEl = document.getElementById('team-total-calc');
        if (fotTotalEl) fotTotalEl.textContent = total.toLocaleString('ru-RU');
        if (total > 0 && costInput) costInput.value = total;
    }

    const saveDateBtn = document.getElementById('save-date');
    if (saveDateBtn) {
        saveDateBtn.addEventListener('click', () => {
            const dateRows = document.querySelectorAll('.date-row');
            const extractedDates = [];
            dateRows.forEach((row) => {
                const dVal = row.querySelector('.row-date').value;
                if (dVal) {
                    extractedDates.push({
                        date: dVal,
                        start: row.querySelector('.row-start').value,
                        end: row.querySelector('.row-end').value
                    });
                }
            });
            if (extractedDates.length === 0) {
                alert('Укажите хотя бы одну дату!');
                return;
            }
            extractedDates.sort((a, b) => new Date(a.date) - new Date(b.date));

            const extractedTeam = [];
            document.querySelectorAll('.custom-team-row').forEach((row) => {
                const checkbox = row.querySelector('.team-checkbox');
                if (checkbox && checkbox.checked) {
                    let memberName = checkbox.value;
                    if (memberName === 'custom') {
                        const nameInput = row.querySelector('.custom-team-name');
                        memberName = nameInput ? nameInput.value.trim() : '';
                    }
                    const feeVal = row.querySelector('.team-fee').value;
                    if (memberName) extractedTeam.push({ name: memberName, fee: feeVal ? Number(feeVal) || 0 : 15000 });
                }
            });

            const existingProj = activeProjects.find((p) => p.id === selectedProjectId);

            const defaultTransport = [
                { model: 'Автомобиль', number: '—', driver: 'Семенов Иван', phone: '+79263451616' },
                { model: 'Автомобиль', number: '—', driver: 'Юра', phone: '+79166298513' }
            ];

            const projectData = {
                id: isEditMode && existingProj ? existingProj.id : Date.now().toString(),
                title: titleInput.value.trim() || 'Без названия',
                contractor: contractorInput.value.trim() || '',
                address: addressInput.value.trim() || '',
                metro: metroInput.value.trim() || '',
                dates: extractedDates,
                team: extractedTeam,
                cost: costInput.value ? Number(costInput.value) || 0 : 15000,
                method: methodInput.value || 'Наличные',
                status: statusInput?.value || 'preparation',
                isPaid: isEditMode && existingProj ? Boolean(existingProj.isPaid) : false,
                checkinList: isEditMode && existingProj && Array.isArray(existingProj.checkinList) ? existingProj.checkinList : [],
                transportList:
                    isEditMode && existingProj && Array.isArray(existingProj.transportList) && existingProj.transportList.length > 0
                        ? existingProj.transportList
                        : defaultTransport
            };

            const existingIndex = activeProjects.findIndex((proj) => proj.id === projectData.id);
            if (existingIndex > -1) activeProjects[existingIndex] = projectData;
            else activeProjects.push(projectData);

            activeProjects.sort((a, b) => getFirstProjectDateTimestamp(a) - getFirstProjectDateTimestamp(b));
            selectedProjectId = projectData.id;
            selectedMonthKey = getProjectMonthKey(projectData);

            syncData(projectData, null);
            renderTimeline();
            renderUpcomingProjects();
            updateContentArea();
            localStorage.removeItem(PROJECT_DRAFT_KEY);
            closeModal();
        });
    }

    function getProjectMonthKey(project, dateValue = '') {
        const firstDate = dateValue || (Array.isArray(project?.dates) && project.dates.length > 0 ? project.dates[0].date : '');
        const date = new Date(firstDate);
        return Number.isNaN(date.getTime()) ? '' : `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
    }

    function shiftSelectedMonth(offset) {
        if (!selectedMonthKey) {
            const now = new Date();
            selectedMonthKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
        }
        const [year, month] = selectedMonthKey.split('-').map(Number);
        const next = new Date(year, month - 1 + offset, 1);
        selectedMonthKey = `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, '0')}`;
        renderTimeline();
    }

    const monthPrevBtn = document.getElementById('month-prev-btn');
    const monthNextBtn = document.getElementById('month-next-btn');
    const monthCurrentBtn = document.getElementById('month-current-btn');
    if (monthPrevBtn) monthPrevBtn.addEventListener('click', () => shiftSelectedMonth(-1));
    if (monthNextBtn) monthNextBtn.addEventListener('click', () => shiftSelectedMonth(1));
    if (monthCurrentBtn) {
        monthCurrentBtn.addEventListener('click', () => {
            const now = new Date();
            selectedMonthKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
            renderTimeline();
        });
    }
    const clearDateFilterBtn = document.querySelector('#clear-date-filter');
    if (clearDateFilterBtn) {
        clearDateFilterBtn.addEventListener('click', () => {
            const initialSelection = getDefaultProjectSelection(activeProjects);
            if (initialSelection) {
                selectedProjectId = initialSelection.project.id;
                selectedMonthKey = getProjectMonthKey(initialSelection.project, initialSelection.date);
            } else {
                const now = new Date();
                selectedMonthKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
            }
            renderTimeline();
            if (selectedProjectId) updateContentArea();
            renderUpcomingProjects();
        });
    }

    function renderTimeline() {
        if (!timeline) return;
        const projectContent = document.getElementById('project-content');
        const monthCurrentBtn = document.getElementById('month-current-btn');
        timeline.innerHTML = '';

        if (!selectedMonthKey) {
            if (activeProjects.length > 0) {
                const selectedProject = activeProjects.find((project) => project.id === selectedProjectId) || activeProjects[0];
                selectedMonthKey = getProjectMonthKey(selectedProject);
            } else {
                const now = new Date();
                selectedMonthKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
            }
        }

        if (selectedMonthKey && monthCurrentBtn) {
            const [year, month] = selectedMonthKey.split('-').map(Number);
            monthCurrentBtn.textContent = new Intl.DateTimeFormat('ru-RU', { month: 'long', year: 'numeric' }).format(new Date(year, month - 1, 1));
        }
        const clearDateFilterBtn = document.querySelector('#clear-date-filter');
        const initialSelection = getDefaultProjectSelection(activeProjects);
        const defaultMonthKey = initialSelection
            ? getProjectMonthKey(initialSelection.project, initialSelection.date)
            : '';
        if (clearDateFilterBtn) {
            clearDateFilterBtn.classList.toggle('hidden', !defaultMonthKey || selectedMonthKey === defaultMonthKey);
        }

        const monthProjects = activeProjects.filter((project) =>
            Array.isArray(project.dates) &&
            project.dates.some((date) => getProjectMonthKey(project, date?.date) === selectedMonthKey) &&
            projectMatchesSearch(project) &&
            projectMatchesQuickFilter(project)
        );

        if (monthProjects.length > 0) {
            if (!monthProjects.some((project) => project.id === selectedProjectId)) {
                selectedProjectId = monthProjects[0].id;
                updateContentArea();
            }
            if (projectContent) {
                projectContent.classList.remove('hidden');
                setTimeout(() => projectContent.classList.remove('opacity-0'), 50);
            }
        } else {
            if (projectContent) projectContent.classList.add('hidden', 'opacity-0');
            timeline.innerHTML = `<div class="col-span-4 text-center text-gray-500 text-sm py-4 border border-dashed border-gray-800 rounded-2xl">В этом месяце нет проектов</div>`;
            return;
        }

        monthProjects.forEach((project) => {
            const isActive = project.id === selectedProjectId;
            const icon = document.createElement('button');
            const datesInMonth = project.dates.filter((date) => getProjectMonthKey(project, date?.date) === selectedMonthKey);
            const firstDateStr = datesInMonth[0]?.date || '';
            const firstDate = new Date(firstDateStr);
            const isValidDate = !Number.isNaN(firstDate.getTime());

            const day = isValidDate ? firstDate.getDate() : '—';
            const month = isValidDate ? new Intl.DateTimeFormat('ru-RU', { month: 'short' }).format(firstDate).replace('.', '') : '';
            const weekday = isValidDate ? new Intl.DateTimeFormat('ru-RU', { weekday: 'short' }).format(firstDate) : '';
            const datesCount = datesInMonth.length;
            const multiBadge = datesCount > 1 ? `<div class="absolute top-1 right-1 bg-sky-500 text-white text-[9px] font-bold px-1 rounded-full shadow">+${datesCount - 1}</div>` : '';

            const borderStyle = project.isPaid && !isActive ? 'border-green-500/40 text-green-400 bg-green-900/10' : 'border-white/10 text-gray-300 bg-gray-800/60';
            icon.className = `date-icon month-card-enter w-full rounded-2xl flex flex-col items-center justify-center border outline-none shadow-sm backdrop-blur-md ${isActive ? 'active text-white' : borderStyle}`;
            icon.style.animationDelay = `${monthProjects.indexOf(project) * 55}ms`;
            icon.innerHTML = `
                ${multiBadge}
                <span class="text-[9px] uppercase font-extrabold ${isActive ? 'text-sky-100' : 'text-sky-400'} tracking-wider z-10">${escapeHtml(weekday)}</span>
                <span class="text-[9px] uppercase font-bold ${isActive ? 'text-white' : 'opacity-60'} tracking-widest z-10">${escapeHtml(month)}</span>
                <span class="text-xl font-black leading-none ${isActive ? 'text-white' : ''} mt-0.5 z-10">${escapeHtml(day)}</span>`;

            icon.addEventListener('click', () => {
                selectedProjectId = project.id;
                renderTimeline();
                updateContentArea();
                if (projectContent) {
                    projectContent.scrollIntoView({ behavior: 'smooth', block: 'start' });
                }
            });
            timeline.appendChild(icon);
        });
        if (window.lucide) lucide.createIcons();
    }

    async function updateContentArea() {
        const project = activeProjects.find((p) => p.id === selectedProjectId);
        if (!project) return;

        const titleLabel = document.getElementById('project-title-label');
        if (titleLabel) titleLabel.textContent = project.title || 'Без названия';

        const existingStatus = document.getElementById('project-status-label');
        if (existingStatus) existingStatus.remove();
        if (titleLabel) {
            const statusLabel = document.createElement('span');
            statusLabel.id = 'project-status-label';
            statusLabel.className = 'ml-2 inline-flex align-middle text-[9px] px-2 py-1 rounded-full border border-sky-500/30 bg-sky-950/50 text-sky-300';
            statusLabel.textContent = getStatusLabel(getProjectStatus(project));
            titleLabel.appendChild(statusLabel);
        }

        const contrLabel = document.getElementById('project-contractor-label');
        if (contrLabel) {
            if (project.contractor) {
                contrLabel.classList.remove('hidden');
                contrLabel.textContent = `Контрагент: ${project.contractor}`;
            } else {
                contrLabel.classList.add('hidden');
            }
        }

        const locContainer = document.getElementById('project-location-container');
        if (locContainer) {
            if (project.address || project.metro) {
                locContainer.classList.remove('hidden');
                let locHtml = `<div class="bg-black/30 border border-white/5 rounded-2xl p-4 mb-2 shadow-inner">`;
                if (project.address) {
                    locHtml += `<div class="flex items-start gap-2 mb-2"><i data-lucide="map-pin" class="w-4 h-4 text-sky-400 shrink-0 mt-0.5"></i><a href="https://yandex.ru/maps/?text=${encodeURIComponent(project.address)}" target="_blank" rel="noopener noreferrer" class="text-[13px] text-sky-100 font-medium hover:text-sky-300 underline underline-offset-4 decoration-sky-500/30">${escapeHtml(project.address)}</a></div>`;
                }
                if (project.metro) {
                    locHtml += `<div class="flex items-start gap-2 mb-1"><div class="w-4 h-4 rounded-full bg-red-500/20 text-red-500 flex items-center justify-center shrink-0 mt-0.5 border border-red-500/30"><i data-lucide="navigation" class="w-2.5 h-2.5"></i></div><span class="text-[13px] text-gray-200 font-medium"><span class="block text-[10px] text-gray-400 mb-0.5">Ближайший транспорт</span>${escapeHtml(project.metro)}</span></div>`;
                }
                if (project.address) {
                    locHtml += `<div class="mt-2"><a href="https://yandex.ru/maps/?rtext=~${encodeURIComponent(project.address)}" target="_blank" rel="noopener noreferrer" class="inline-flex items-center gap-1.5 text-[11px] text-sky-300 font-bold"><i data-lucide="route" class="w-3.5 h-3.5"></i> Построить маршрут</a><span class="block mt-1 text-[10px] text-gray-500">В Картах можно выбрать транспорт и посмотреть время в пути</span></div>`;
                }
                locHtml += `</div>`;
                locContainer.innerHTML = locHtml;
                if (window.lucide) lucide.createIcons({ root: locContainer });
            } else {
                locContainer.classList.add('hidden');
            }
        }

        const datesContainer = document.getElementById('project-dates-container');
        if (datesContainer) {
            datesContainer.innerHTML = '';
            const dates = Array.isArray(project.dates) ? project.dates : [];

            dates.forEach(async (d, index) => {
                const dateObj = new Date(d.date);
                const formattedDate = Number.isNaN(dateObj.getTime())
                    ? d.date || 'Дата не указана'
                    : new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' }).format(dateObj);
                const timeHtml =
                    d.start || d.end
                        ? `<div class="flex items-center gap-1.5 text-sky-200 text-[11px] font-bold bg-sky-950/60 px-2.5 py-1 rounded-xl border border-sky-500/50 w-fit drop-shadow"><i data-lucide="clock" class="w-3.5 h-3.5 text-sky-400"></i> ${escapeHtml(d.start || '09:00')} - ${escapeHtml(d.end || '23:00')}</div>`
                        : '';

                const row = document.createElement('div');
                row.className = 'animated-info-card weather-card-frame p-4 rounded-3xl shadow-2xl flex flex-col gap-3 backdrop-blur-md relative';
                row.innerHTML = `
                    <canvas id="sky-canvas-${escapeHtml(project.id)}-${index}" class="sky-canvas"></canvas>
                    <div class="card-content weather-card-header">
                        <div class="weather-card-date">
                            <div class="flex items-center gap-2 text-sky-300 text-xs font-extrabold uppercase tracking-wide drop-shadow">
                                <i data-lucide="calendar" class="w-4 h-4 text-sky-400"></i> ${escapeHtml(formattedDate)}
                            </div>
                            ${timeHtml}
                        </div>
                        <div id="weather-det-${escapeHtml(project.id)}-${index}" class="card-content weather-readout">
                            <div class="weather-chip weather-chip-loading">
                                <span class="weather-symbol weather-float" aria-hidden="true">◌</span>
                                <span class="weather-copy"><span class="weather-condition">Прогноз</span><span class="weather-temperature">…</span></span>
                            </div>
                        </div>
                    </div>
                    <div class="card-content solar-widget">
                        <div class="solar-heading">
                            <span class="solar-title"><i data-lucide="sun" class="w-3.5 h-3.5"></i> Световой день</span>
                            <span class="solar-caption">ВОСХОД <span aria-hidden="true">·</span> ЗАКАТ</span>
                        </div>
                        <div class="solar-visual" aria-hidden="true">
                            <svg class="solar-arc" viewBox="0 0 300 32" preserveAspectRatio="none">
                                <path d="M 2 30 Q 150 -10 298 30"></path>
                            </svg>
                            <span class="solar-marker"></span>
                        </div>
                        <div class="solar-timepoints">
                            <div class="solar-timepoint solar-timepoint-dawn">
                                <span class="solar-time-icon"><i data-lucide="sunrise" class="w-4 h-4"></i></span>
                                <span class="solar-time-copy"><span class="solar-time-label">Восход</span><strong id="sunrise-${escapeHtml(project.id)}-${index}">--:--</strong></span>
                            </div>
                            <div class="solar-timepoint solar-timepoint-dusk">
                                <span class="solar-time-icon"><i data-lucide="sunset" class="w-4 h-4"></i></span>
                                <span class="solar-time-copy"><span class="solar-time-label">Закат</span><strong id="sunset-${escapeHtml(project.id)}-${index}">--:--</strong></span>
                            </div>
                        </div>
                    </div>`;
                datesContainer.appendChild(row);
                if (window.lucide) lucide.createIcons({ root: row });

                const canvas = document.getElementById(`sky-canvas-${project.id}-${index}`);
                if (canvas) {
                    const ctx = canvas.getContext('2d');
                    canvas.width = row.offsetWidth || 350;
                    canvas.height = row.offsetHeight || 140;

                    let weatherType = 'unknown';
                    let weatherLabel = 'Ясно';
                    const parseClockMinutes = (value) => {
                        const [hours, minutes] = String(value || '').split(':').map(Number);
                        return Number.isFinite(hours) && Number.isFinite(minutes) ? hours * 60 + minutes : null;
                    };
                    const currentTime = new Date();
                    const scheduledMinutes = parseClockMinutes(d.start) ?? currentTime.getHours() * 60 + currentTime.getMinutes();
                    let timeOfDay = scheduledMinutes < 6 * 60 || scheduledMinutes >= 21 * 60 ? 'night' : 'day';
                    let isNight = timeOfDay === 'night';
                    let noForecastMessage = 'Нет прогноза';

                    try {
                        if (!d.date || Number.isNaN(dateObj.getTime())) {
                            throw new Error('Некорректная дата');
                        }
                        const today = new Date();
                        today.setHours(0, 0, 0, 0);
                        const eventDay = new Date(dateObj);
                        eventDay.setHours(0, 0, 0, 0);
                        const dayOffset = Math.round((eventDay.getTime() - today.getTime()) / 86400000);
                        if (dayOffset > 14) {
                            noForecastMessage = 'Прогноз появится ближе к дате';
                            throw new Error('Дата выходит за горизонт прогноза');
                        }
                        const weatherEndpoint = dayOffset < -7
                            ? 'https://archive-api.open-meteo.com/v1/archive'
                            : 'https://api.open-meteo.com/v1/forecast';
                        const weatherController = new AbortController();
                        const weatherTimeout = window.setTimeout(() => weatherController.abort(), 8000);
                        let res;
                        try {
                            res = await fetch(
                                `${weatherEndpoint}?latitude=55.7522&longitude=37.6156&daily=weather_code,temperature_2m_max,sunrise,sunset&timezone=Europe%2FMoscow&start_date=${encodeURIComponent(d.date)}&end_date=${encodeURIComponent(d.date)}`,
                                { signal: weatherController.signal }
                            );
                        } finally {
                            window.clearTimeout(weatherTimeout);
                        }
                        if (!res.ok) throw new Error(`Ошибка прогноза: ${res.status}`);
                        const data = await res.json();

                        if (data.daily && data.daily.weather_code && data.daily.weather_code.length > 0) {
                            const code = data.daily.weather_code[0];
                            const temp = Math.round(data.daily.temperature_2m_max[0]);
                            const sunrise = data.daily.sunrise[0].split('T')[1].substring(0, 5);
                            const sunset = data.daily.sunset[0].split('T')[1].substring(0, 5);
                            const sunriseMinutes = parseClockMinutes(sunrise);
                            const sunsetMinutes = parseClockMinutes(sunset);
                            weatherType = 'clear';

                            const sunriseEl = document.getElementById(`sunrise-${project.id}-${index}`);
                            const sunsetEl = document.getElementById(`sunset-${project.id}-${index}`);
                            if (sunriseEl) sunriseEl.textContent = sunrise;
                            if (sunsetEl) sunsetEl.textContent = sunset;

                            if (code === 45 || code === 48) {
                                weatherType = 'fog';
                                weatherLabel = 'Туман';
                            } else if ((code >= 71 && code <= 77) || code === 85 || code === 86) {
                                weatherType = 'snow';
                                weatherLabel = 'Снег';
                            } else if (code >= 95) {
                                weatherType = 'storm';
                                weatherLabel = 'Гроза';
                            } else if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) {
                                weatherType = 'rain';
                                weatherLabel = 'Дождь';
                            } else if (code >= 1 && code <= 3) {
                                weatherType = 'clouds';
                                weatherLabel = 'Облачно';
                            }

                            if (sunriseMinutes !== null && sunsetMinutes !== null) {
                                if (scheduledMinutes < sunriseMinutes - 30 || scheduledMinutes >= sunsetMinutes + 30) {
                                    timeOfDay = 'night';
                                } else if (scheduledMinutes < sunriseMinutes + 60) {
                                    timeOfDay = 'dawn';
                                } else if (scheduledMinutes >= sunsetMinutes - 60) {
                                    timeOfDay = 'dusk';
                                } else {
                                    timeOfDay = 'day';
                                }
                            }
                            isNight = timeOfDay === 'night';

                            let icon = '☀️';
                            if (weatherType === 'clouds') icon = isNight ? '☁️' : '⛅';
                            else if (weatherType === 'fog') icon = '🌫️';
                            else if (weatherType === 'rain') icon = '🌧️';
                            else if (weatherType === 'snow') icon = '❄️';
                            else if (weatherType === 'storm') icon = '⛈️';
                            else if (timeOfDay === 'dawn') icon = '🌄';
                            else if (timeOfDay === 'dusk') icon = '🌇';
                            else if (isNight) icon = '🌙';

                            const detBox = document.getElementById(`weather-det-${project.id}-${index}`);
                            if (detBox) {
                                detBox.innerHTML = `
                                    <div class="weather-chip">
                                        <span class="weather-symbol weather-float" aria-hidden="true">${icon}</span>
                                        <span class="weather-copy">
                                            <span class="weather-condition">${weatherLabel}</span>
                                            <span class="weather-temperature">${temp > 0 ? '+' : ''}${temp}°</span>
                                        </span>
                                    </div>`;
                            }
                        } else {
                            throw new Error('Пустые данные погоды');
                        }
                    } catch (err) {
                        const detBox = document.getElementById(`weather-det-${project.id}-${index}`);
                        if (detBox) {
                            detBox.innerHTML = `
                                <div class="weather-chip weather-chip-unavailable">
                                    <span class="weather-symbol" aria-hidden="true">☁</span>
                                    <span class="weather-copy">
                                        <span class="weather-condition">Погода</span>
                                        <span class="weather-unavailable-message">${escapeHtml(noForecastMessage)}</span>
                                    </span>
                                </div>`;
                        }
                    }

                    row.dataset.weather = weatherType;
                    row.dataset.timeOfDay = timeOfDay;

                    const stars = [];
                    if (isNight && (weatherType === 'clear' || weatherType === 'clouds' || weatherType === 'snow')) {
                        for (let s = 0; s < 35; s++) {
                            stars.push({
                                x: Math.random() * canvas.width,
                                y: Math.random() * (canvas.height * 0.7),
                                r: Math.random() * 1.5 + 0.5,
                                alpha: Math.random()
                            });
                        }
                    }

                    class Cloud {
                        constructor() {
                            this.reset(true);
                        }
                        reset(init = false) {
                            this.x = init ? Math.random() * canvas.width : -190;
                            this.y = canvas.height * (Math.random() * 0.32 + 0.12);
                            this.speed = Math.random() * 0.08 + 0.03;
                            this.scale = Math.random() * 0.35 + 0.62;
                            this.widthScale = Math.random() * 0.35 + 0.9;
                            this.opacity = weatherType === 'fog' ? 0.3 : isNight ? 0.26 : 0.42;
                        }
                        update() {
                            this.x += this.speed;
                            if (this.x - 100 > canvas.width) this.reset(false);
                        }
                        draw() {
                            ctx.save();
                            ctx.translate(this.x, this.y);
                            ctx.scale(this.scale * this.widthScale, this.scale);
                            ctx.globalAlpha = this.opacity;

                            let cloudColors = ['#ffffff', '#f8fafc', '#94a3b8'];
                            if (weatherType === 'fog') cloudColors = ['#f8fafc', '#cbd5e1', '#94a3b8'];
                            else if (weatherType === 'snow') cloudColors = ['#ffffff', '#e0f2fe', '#94a3b8'];
                            else if (weatherType === 'rain') cloudColors = ['#e2e8f0', '#94a3b8', '#475569'];
                            else if (weatherType === 'storm') cloudColors = ['#cbd5e1', '#64748b', '#334155'];
                            else if (isNight) cloudColors = ['#e2e8f0', '#94a3b8', '#475569'];

                            const cloudGradient = ctx.createLinearGradient(0, -42, 0, 44);
                            cloudGradient.addColorStop(0, cloudColors[0]);
                            cloudGradient.addColorStop(0.48, cloudColors[1]);
                            cloudGradient.addColorStop(1, cloudColors[2]);

                            ctx.beginPath();
                            ctx.moveTo(-72, 18);
                            ctx.bezierCurveTo(-84, 5, -75, -15, -54, -15);
                            ctx.bezierCurveTo(-51, -38, -19, -43, -4, -24);
                            ctx.bezierCurveTo(7, -49, 44, -43, 50, -20);
                            ctx.bezierCurveTo(74, -25, 89, -7, 78, 12);
                            ctx.bezierCurveTo(101, 18, 93, 41, 69, 42);
                            ctx.lineTo(-53, 42);
                            ctx.bezierCurveTo(-77, 43, -87, 31, -72, 18);
                            ctx.closePath();
                            ctx.fillStyle = cloudGradient;
                            ctx.shadowColor = isNight ? 'rgba(2, 6, 23, 0.42)' : 'rgba(15, 23, 42, 0.24)';
                            ctx.shadowBlur = weatherType === 'fog' ? 20 : 14;
                            ctx.shadowOffsetY = 5;
                            ctx.fill();

                            ctx.shadowColor = 'transparent';
                            ctx.shadowBlur = 0;
                            ctx.shadowOffsetY = 0;
                            ctx.globalAlpha = this.opacity * 0.32;
                            ctx.strokeStyle = isNight ? 'rgba(226, 232, 240, 0.32)' : 'rgba(255, 255, 255, 0.48)';
                            ctx.lineWidth = 0.8;
                            ctx.stroke();

                            ctx.globalAlpha = this.opacity * 0.26;
                            const highlight = ctx.createRadialGradient(-27, -23, 1, -27, -23, 49);
                            highlight.addColorStop(0, cloudColors[0]);
                            highlight.addColorStop(1, 'rgba(255, 255, 255, 0)');
                            ctx.beginPath();
                            ctx.ellipse(-27, -22, 43, 18, -0.12, 0, Math.PI * 2);
                            ctx.fillStyle = highlight;
                            ctx.fill();
                            ctx.restore();
                        }
                    }

                    const clouds = [];
                    if (weatherType === 'clouds' || weatherType === 'fog' || weatherType === 'rain' || weatherType === 'storm' || weatherType === 'snow') {
                        for (let c = 0; c < 3; c++) clouds.push(new Cloud());
                    }

                    const particles = [];
                    if (weatherType === 'rain' || weatherType === 'storm' || weatherType === 'snow') {
                        for (let p = 0; p < 45; p++) {
                            particles.push({
                                x: Math.random() * canvas.width,
                                y: Math.random() * canvas.height,
                                length: weatherType === 'rain' || weatherType === 'storm' ? Math.random() * 12 + 8 : Math.random() * 3 + 2,
                                speed: weatherType === 'rain' || weatherType === 'storm' ? Math.random() * 4 + 5 : Math.random() * 1 + 1,
                                radius: weatherType === 'snow' ? Math.random() * 2 + 1 : 1
                            });
                        }
                    }

                    const skyPalettes = {
                        clear: {
                            day: ['#0284c7', '#38bdf8', '#bae6fd'],
                            dawn: ['#312e81', '#f97316', '#fde68a'],
                            dusk: ['#6366f1', '#fb7185', '#fdba74'],
                            night: ['#020617', '#172554', '#0f172a']
                        },
                        clouds: {
                            day: ['#334155', '#64748b', '#94a3b8'],
                            dawn: ['#312e81', '#475569', '#c2410c'],
                            dusk: ['#4f46e5', '#94a3b8', '#fdba74'],
                            night: ['#0f172a', '#1e293b', '#172554']
                        },
                        fog: {
                            day: ['#64748b', '#94a3b8', '#cbd5e1'],
                            dawn: ['#475569', '#78716c', '#d6a56a'],
                            dusk: ['#64748b', '#a8a29e', '#fde68a'],
                            night: ['#1e293b', '#334155', '#475569']
                        },
                        rain: {
                            day: ['#1e3a5f', '#334155', '#64748b'],
                            dawn: ['#312e81', '#334155', '#7c2d12'],
                            dusk: ['#475569', '#64748b', '#fb923c'],
                            night: ['#020617', '#0f172a', '#1e293b']
                        },
                        snow: {
                            day: ['#38bdf8', '#7dd3fc', '#e0f2fe'],
                            dawn: ['#3730a3', '#7c6f91', '#fed7aa'],
                            dusk: ['#6366f1', '#a5b4fc', '#ffedd5'],
                            night: ['#0f172a', '#1e3a5f', '#334155']
                        },
                        storm: {
                            day: ['#334155', '#475569', '#64748b'],
                            dawn: ['#312e81', '#44403c', '#7c2d12'],
                            dusk: ['#4338ca', '#7c3aed', '#c2410c'],
                            night: ['#020617', '#1e1b4b', '#312e81']
                        },
                        unknown: {
                            day: ['#334155', '#475569', '#64748b'],
                            dawn: ['#312e81', '#475569', '#c2410c'],
                            dusk: ['#475569', '#a16207', '#fdba74'],
                            night: ['#020617', '#172033', '#1e293b']
                        }
                    };

                    function animateSky() {
                        const grad = ctx.createLinearGradient(0, 0, 0, canvas.height);
                        const palette = skyPalettes[weatherType]?.[timeOfDay] || skyPalettes.unknown.day;
                        grad.addColorStop(0, palette[0]);
                        grad.addColorStop(0.55, palette[1]);
                        grad.addColorStop(1, palette[2]);
                        ctx.fillStyle = grad;
                        ctx.fillRect(0, 0, canvas.width, canvas.height);

                        if (isNight) {
                            stars.forEach((st) => {
                                st.alpha += Math.random() * 0.04 - 0.02;
                                if (st.alpha < 0.1) st.alpha = 0.1;
                                if (st.alpha > 1) st.alpha = 1;
                                ctx.fillStyle = `rgba(255, 255, 255, ${st.alpha})`;
                                ctx.beginPath();
                                ctx.arc(st.x, st.y, st.r, 0, Math.PI * 2);
                                ctx.fill();
                            });
                        }

                        clouds.forEach((cl) => {
                            cl.update();
                            cl.draw();
                        });

                        particles.forEach((pt) => {
                            ctx.beginPath();
                            if (weatherType === 'rain' || weatherType === 'storm') {
                                ctx.strokeStyle = 'rgba(186, 230, 253, 0.6)';
                                ctx.lineWidth = 1.2;
                                ctx.moveTo(pt.x, pt.y);
                                ctx.lineTo(pt.x - 1, pt.y + pt.length);
                                ctx.stroke();
                            } else if (weatherType === 'snow') {
                                ctx.fillStyle = 'rgba(255, 255, 255, 0.8)';
                                ctx.arc(pt.x, pt.y, pt.radius, 0, Math.PI * 2);
                                ctx.fill();
                            }
                            pt.y += pt.speed;
                            if (weatherType === 'snow') pt.x += Math.sin(pt.y * 0.05) * 0.5;
                            if (pt.y > canvas.height) {
                                pt.y = -10;
                                pt.x = Math.random() * canvas.width;
                            }
                        });

                        requestAnimationFrame(animateSky);
                    }
                    animateSky();
                }
            });
        }

        const teamContainer = document.getElementById('project-team-container');
        const teamListHtml = document.getElementById('project-team-list');
        if (teamContainer && teamListHtml) {
            if (Array.isArray(project.team) && project.team.length > 0) {
                teamContainer.classList.remove('hidden');
                teamListHtml.innerHTML = '';
                let teamTotal = 0;
                project.team.forEach((member) => {
                    const fee = Number(member.fee) || 0;
                    teamTotal += fee;
                    teamListHtml.innerHTML += `<div class="flex justify-between items-center py-1.5 border-b border-white/5 last:border-0"><span class="text-xs text-gray-300 flex items-center gap-2 font-medium truncate pr-2"><i data-lucide="user" class="w-3.5 h-3.5 text-sky-400"></i> ${escapeHtml(member.name)}</span><span class="text-xs font-bold text-white shrink-0">${fee.toLocaleString('ru-RU')} ₽</span></div>`;
                });
                const teamTotalEl = document.getElementById('project-team-total');
                if (teamTotalEl) teamTotalEl.textContent = `${teamTotal.toLocaleString('ru-RU')} ₽`;
                if (window.lucide) lucide.createIcons({ root: teamContainer });
            } else {
                teamContainer.classList.add('hidden');
            }
        }

        const financeBlock = document.getElementById('finance-block');
        const projectCostLabel = document.getElementById('project-cost-label');
        const projectMethodLabel = document.getElementById('project-method-label');
        const markPaidBtn = document.getElementById('mark-paid-btn');
        const paidStatus = document.getElementById('paid-status');
        const shareTelegramBtn = document.getElementById('share-telegram-btn');

        const cost = Number(project.cost) || 0;
        if (financeBlock && projectCostLabel && projectMethodLabel && markPaidBtn && paidStatus && shareTelegramBtn) {
            if (cost > 0) {
                financeBlock.classList.remove('hidden');
                projectCostLabel.textContent = `${cost.toLocaleString('ru-RU')} ₽`;
                projectMethodLabel.textContent = project.method || 'Наличные';
                if (project.isPaid) {
                    markPaidBtn.classList.add('hidden');
                    paidStatus.classList.remove('hidden');
                    shareTelegramBtn.classList.remove('hidden');
                    projectCostLabel.className = 'text-2xl font-bold text-green-400';
                } else {
                    markPaidBtn.classList.remove('hidden');
                    paidStatus.classList.add('hidden');
                    shareTelegramBtn.classList.add('hidden');
                    projectCostLabel.className = 'text-2xl font-bold text-white';
                }
            } else {
                financeBlock.classList.add('hidden');
            }
        }
    }

    function renderCheckinSection(project) {
        const container = document.getElementById('checkin-list');
        const counter = document.getElementById('attendance-counter');
        const searchInput = document.getElementById('checkin-search');
        if (!container) return;

        if (!Array.isArray(project.checkinList)) {
            project.checkinList = [
                { name: 'Сергей Филин', role: 'Народный артист РФ', arrivedTime: null, leftTime: null },
                { name: 'Диана Гурцкая', role: 'Народная артистка РФ', arrivedTime: null, leftTime: null },
                { name: 'Миа Бойка (Елизавета Бойко)', role: 'Солистка', arrivedTime: null, leftTime: null },
                { name: 'Алексей Чумаков', role: 'Солист', arrivedTime: null, leftTime: null }
            ];
        }

        const filterText = searchInput ? searchInput.value.toLowerCase() : '';
        container.innerHTML = '';
        let onSiteCount = 0;

        project.checkinList.forEach((person, index) => {
            if (person.arrivedTime && !person.leftTime) onSiteCount++;
            if (
                filterText &&
                !(person.name || '').toLowerCase().includes(filterText) &&
                !(person.role || '').toLowerCase().includes(filterText)
            ) {
                return;
            }

            const item = document.createElement('div');
            item.className = 'bg-black/30 p-3 rounded-2xl border border-white/5 flex flex-col gap-2';
            item.innerHTML = `
                <div class="flex justify-between items-start">
                    <div>
                        <div class="text-xs font-bold text-white">${escapeHtml(person.name)}</div>
                        <div class="text-[10px] text-gray-400">${escapeHtml(person.role)}</div>
                    </div>
                    <div class="flex flex-col items-end text-[10px]">
                        <span class="text-green-400 font-bold">Вход: ${escapeHtml(person.arrivedTime || '—')}</span>
                        <span class="text-red-400 font-bold">Выход: ${escapeHtml(person.leftTime || '—')}</span>
                    </div>
                </div>
                <div class="flex gap-2 mt-1">
                    <button type="button" class="arrived-btn flex-1 bg-green-600/20 text-green-400 hover:bg-green-600/30 text-[11px] font-bold py-2 px-2 rounded-xl glow-green transition-colors flex justify-center items-center gap-1 active:scale-95" data-index="${index}">
                        <i data-lucide="log-in" class="w-3.5 h-3.5"></i> На площадке
                    </button>
                    <button type="button" class="left-btn flex-1 bg-red-600/20 text-red-400 hover:bg-red-600/30 text-[11px] font-bold py-2 px-2 rounded-xl glow-red transition-colors flex justify-center items-center gap-1 active:scale-95" data-index="${index}">
                        <i data-lucide="log-out" class="w-3.5 h-3.5"></i> Уехал
                    </button>
                </div>`;
            container.appendChild(item);
        });

        if (counter) counter.textContent = `${onSiteCount} / ${project.checkinList.length} на площадке`;
        if (window.lucide) lucide.createIcons({ root: container });

        container.querySelectorAll('.arrived-btn').forEach((btn) => {
            btn.addEventListener('click', (e) => {
                const idx = Number(e.currentTarget.getAttribute('data-index'));
                if (project.checkinList[idx]) {
                    project.checkinList[idx].arrivedTime = new Date().toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
                    syncData(project, null);
                    renderCheckinSection(project);
                }
            });
        });

        container.querySelectorAll('.left-btn').forEach((btn) => {
            btn.addEventListener('click', (e) => {
                const idx = Number(e.currentTarget.getAttribute('data-index'));
                if (project.checkinList[idx]) {
                    project.checkinList[idx].leftTime = new Date().toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
                    syncData(project, null);
                    renderCheckinSection(project);
                }
            });
        });
    }

    const checkinSearch = document.getElementById('checkin-search');
    if (checkinSearch) {
        checkinSearch.addEventListener('input', () => {
            const project = activeProjects.find((p) => p.id === selectedProjectId);
            if (project) renderCheckinSection(project);
        });
    }

    function renderTransportSection(project) {
        const container = document.getElementById('transport-list');
        if (!container) return;
        if (!Array.isArray(project.transportList)) {
            project.transportList = [
                { model: 'Автомобиль', number: '—', driver: 'Семенов Иван', phone: '+79263451616' },
                { model: 'Автомобиль', number: '—', driver: 'Юра', phone: '+79166298513' }
            ];
        }
        container.innerHTML = '';
        if (project.transportList.length === 0) {
            container.innerHTML = `<div class="text-center text-gray-500 text-xs py-2">Транспорт не добавлен</div>`;
            return;
        }
        project.transportList.forEach((car, index) => {
            const item = document.createElement('div');
            item.className = 'bg-black/30 p-3 rounded-2xl border border-white/5 flex flex-col gap-2';
            const cleanPhone = car.phone ? String(car.phone).replace(/[^\d+]/g, '') : '';
            item.innerHTML = `
                <div class="flex justify-between items-start">
                    <div>
                        <div class="text-xs font-bold text-white flex items-center gap-1.5"><i data-lucide="car" class="w-3.5 h-3.5 text-purple-400"></i> ${escapeHtml(car.model)}</div>
                        <div class="text-xs font-mono text-yellow-400 font-bold mt-0.5">${escapeHtml(car.number)}</div>
                    </div>
                    <button type="button" class="delete-car text-red-400/80 hover:text-red-400 p-1" data-index="${index}"><i data-lucide="trash-2" class="w-4 h-4"></i></button>
                </div>
                <div class="flex justify-between items-center bg-gray-950/50 p-2 rounded-xl border border-white/5 mt-1">
                    <div>
                        <div class="text-[11px] text-gray-300 font-medium">${escapeHtml(car.driver || 'Водитель не указан')}</div>
                        <div class="text-[10px] text-gray-500">${escapeHtml(car.phone || 'Нет телефона')}</div>
                    </div>
                    ${cleanPhone ? `<a href="tel:${escapeHtml(cleanPhone)}" class="bg-green-600/20 text-green-400 hover:bg-green-600/30 p-2 rounded-xl glow-green flex items-center gap-1 text-xs font-bold"><i data-lucide="phone" class="w-3.5 h-3.5"></i> Звонок</a>` : ''}
                </div>`;
            container.appendChild(item);
        });
        if (window.lucide) lucide.createIcons({ root: container });
        container.querySelectorAll('.delete-car').forEach((btn) => {
            btn.addEventListener('click', (e) => {
                const idx = Number(e.currentTarget.getAttribute('data-index'));
                project.transportList.splice(idx, 1);
                syncData(project, null);
                renderTransportSection(project);
            });
        });
    }

    const transportModal = document.getElementById('transport-modal');
    const addTransportBtn = document.getElementById('add-transport-btn');
    if (addTransportBtn && transportModal) {
        addTransportBtn.addEventListener('click', () => {
            document.getElementById('tr-model').value = '';
            document.getElementById('tr-number').value = '';
            document.getElementById('tr-driver').value = '';
            document.getElementById('tr-phone').value = '';
            transportModal.classList.remove('hidden');
            transportModal.classList.add('flex');
        });
    }

    const cancelTransportBtn = document.getElementById('cancel-transport');
    if (cancelTransportBtn && transportModal) {
        cancelTransportBtn.addEventListener('click', () => {
            transportModal.classList.remove('flex');
            transportModal.classList.add('hidden');
        });
    }

    const pickContactBtn = document.getElementById('pick-contact-btn');
    if (pickContactBtn) {
        pickContactBtn.addEventListener('click', async () => {
            if ('contacts' in navigator && navigator.contacts && typeof navigator.contacts.select === 'function') {
                try {
                    const contacts = await navigator.contacts.select(['name', 'tel'], { multiple: false });
                    if (contacts && contacts.length > 0) {
                        const c = contacts[0];
                        if (c.name && c.name[0]) document.getElementById('tr-driver').value = c.name[0];
                        if (c.tel && c.tel[0]) document.getElementById('tr-phone').value = c.tel[0];
                    }
                } catch (err) {
                    if (err.name !== 'AbortError') alert('Не удалось выбрать контакт.');
                }
            } else {
                alert('Выбор из адресной книги поддерживается только в мобильных браузерах с Contact Picker API.');
            }
        });
    }

    const saveTransportBtn = document.getElementById('save-transport');
    if (saveTransportBtn && transportModal) {
        saveTransportBtn.addEventListener('click', () => {
            const model = document.getElementById('tr-model').value.trim();
            const number = document.getElementById('tr-number').value.trim();
            const driver = document.getElementById('tr-driver').value.trim();
            const phone = document.getElementById('tr-phone').value.trim();
            if (!model && !number) {
                alert('Укажите марку или номер машины!');
                return;
            }
            const project = activeProjects.find((p) => p.id === selectedProjectId);
            if (project) {
                if (!Array.isArray(project.transportList)) project.transportList = [];
                project.transportList.push({
                    model: model || 'Автомобиль',
                    number: number || 'Без номера',
                    driver,
                    phone
                });
                syncData(project, null);
                renderTransportSection(project);
            }
            transportModal.classList.remove('flex');
            transportModal.classList.add('hidden');
        });
    }

    const markPaidBtn = document.getElementById('mark-paid-btn');
    if (markPaidBtn) {
        markPaidBtn.addEventListener('click', () => {
            const project = activeProjects.find((p) => p.id === selectedProjectId);
            if (project) {
                askConfirm({
                    title: 'Отметить проект оплаченным?',
                    message: `Сумма ${Number(project.cost || 0).toLocaleString('ru-RU')} ₽ будет включена в оплаченные.`,
                    actionLabel: 'Оплатить',
                    onConfirm: () => {
                        project.isPaid = true;
                        syncData(project, null);
                        updateContentArea();
                        renderTimeline();
                        renderUpcomingProjects();
                        showToast('Проект отмечен как оплаченный');
                    }
                });
            }
        });
    }

    const paidStatusBtn = document.getElementById('paid-status');
    if (paidStatusBtn) {
        paidStatusBtn.addEventListener('click', () => {
            const project = activeProjects.find((p) => p.id === selectedProjectId);
            if (project) {
                askConfirm({
                    title: 'Снять статус оплаты?',
                    message: 'Проект снова будет показан как не оплаченный.',
                    actionLabel: 'Снять',
                    danger: true,
                    onConfirm: () => {
                        project.isPaid = false;
                        syncData(project, null);
                        updateContentArea();
                        renderTimeline();
                        renderUpcomingProjects();
                        showToast('Статус оплаты снят');
                    }
                });
            }
        });
    }

    const shareTelegramBtn = document.getElementById('share-telegram-btn');
    if (shareTelegramBtn) {
        shareTelegramBtn.addEventListener('click', () => {
            const project = activeProjects.find((p) => p.id === selectedProjectId);
            if (!project) return;
            const cost = Number(project.cost) || 0;
            let text = `✅ ОПЛАТА ПОЛУЧЕНА (ЧЕК)\n\n📁 Проект: ${project.title}\n`;
            if (project.contractor) text += `🏢 Контрагент: ${project.contractor}\n`;
            text += `💰 Сумма: ${cost.toLocaleString('ru-RU')} ₽\n💳 Способ: ${project.method || 'Наличные'}\n`;
            window.open(`https://t.me/share/url?url=&text=${encodeURIComponent(text)}`, '_blank', 'noopener,noreferrer');
        });
    }

    const deleteProjectBtn = document.getElementById('delete-project-btn');
    if (deleteProjectBtn) {
        deleteProjectBtn.addEventListener('click', () => {
            if (!selectedProjectId) return;
            const projectToDelete = activeProjects.find((p) => p.id === selectedProjectId);
            if (!projectToDelete) return;
            askConfirm({
                title: 'Удалить проект?',
                message: `Проект «${projectToDelete.title || 'Без названия'}» будет удалён с устройства и из облака.`,
                actionLabel: 'Удалить',
                danger: true,
                onConfirm: () => {
                    const deletedProject = JSON.parse(JSON.stringify(projectToDelete));
                    const deletedIndex = activeProjects.findIndex((p) => p.id === deletedProject.id);
                    activeProjects = activeProjects.filter((p) => p.id !== deletedProject.id);
                    selectedProjectId = activeProjects.length > 0 ? activeProjects[Math.min(deletedIndex, activeProjects.length - 1)].id : null;
                    syncData(null, deletedProject.id);
                    renderTimeline();
                    renderUpcomingProjects();
                    if (selectedProjectId) updateContentArea();
                    showToast('Проект удалён', 'Отменить', () => {
                        activeProjects.splice(Math.max(0, deletedIndex), 0, deletedProject);
                        activeProjects.sort((a, b) => getFirstProjectDateTimestamp(a) - getFirstProjectDateTimestamp(b));
                        selectedProjectId = deletedProject.id;
                        syncData(deletedProject, null);
                        renderTimeline();
                        renderUpcomingProjects();
                        updateContentArea();
                        showToast('Удаление отменено');
                    }, 7000);
                }
            });
        });
    }

    const editProjectBtn = document.getElementById('edit-project-btn');
    if (editProjectBtn) {
        editProjectBtn.addEventListener('click', () => {
            const project = activeProjects.find((p) => p.id === selectedProjectId);
            if (project) {
                titleInput.value = project.title || '';
                contractorInput.value = project.contractor || '';
                addressInput.value = project.address || '';
                metroInput.value = project.metro || '';
                costInput.value = project.cost || 0;
                methodInput.value = project.method || 'Наличные';
                if (statusInput) statusInput.value = project.status || 'preparation';
                dynamicDatesList.innerHTML = '';
                const dates = Array.isArray(project.dates) && project.dates.length > 0 ? project.dates : [{ date: '', start: '09:00', end: '23:00' }];
                dates.forEach((d) => addDateRow(d.date, d.start || '09:00', d.end || '23:00'));
                renderTeamSelection(project.team);
                openModal(true);
            }
        });
    }

    const shareProjectBtn = document.getElementById('share-project-btn');
    if (shareProjectBtn) {
        shareProjectBtn.addEventListener('click', async () => {
            const project = activeProjects.find((p) => p.id === selectedProjectId);
            if (!project) return;
            const cost = Number(project.cost) || 0;
            let text = `📁 Проект: ${project.title || 'Без названия'}\n`;
            if (project.contractor) text += `🏢 Контрагент: ${project.contractor}\n`;
            if (project.address) text += `📍 Площадка: ${project.address}\n`;
            if (project.metro) text += `🚇 Метро: ${project.metro}\n\nГрафик работы:\n`;
            (Array.isArray(project.dates) ? project.dates : []).forEach((d) => {
                const dt = new Date(d.date);
                const formatted = Number.isNaN(dt.getTime())
                    ? d.date
                    : new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long' }).format(dt);
                text += `📅 ${formatted} ⏰ ${d.start || '09:00'} - ${d.end || '23:00'}\n`;
            });
            if (Array.isArray(project.team) && project.team.length > 0) {
                text += `\n👥 Команда:\n`;
                let teamSum = 0;
                project.team.forEach((m) => {
                    const fee = Number(m.fee) || 0;
                    text += `• ${m.name} — ${fee.toLocaleString('ru-RU')} ₽\n`;
                    teamSum += fee;
                });
                text += `ФОТ Итого: ${teamSum.toLocaleString('ru-RU')} ₽\n`;
            }
            text += `\n💰 Смета: ${cost.toLocaleString('ru-RU')} ₽\n💵 Оплата: ${project.isPaid ? '✅ Оплачено' : '⏳ Ожидается'} (${project.method || 'Наличные'})`;
            if (navigator.share) {
                try {
                    await navigator.share({ title: 'Отчет по проекту', text });
                } catch (err) {
                    if (err.name !== 'AbortError') console.error(err);
                }
            } else if (navigator.clipboard) {
                navigator.clipboard.writeText(text);
                alert('Отчет скопирован в буфер обмена!');
            }
        });
    }

    const uploadInput = document.getElementById('excel-upload');
    const dataContainer = document.getElementById('excel-data-container');
    const emptyState = document.getElementById('excel-empty-state');

    if (uploadInput) {
        uploadInput.addEventListener('change', (e) => {
            const file = e.target.files[0];
            if (!file) return;
            const reader = new FileReader();
            reader.onload = (event) => {
                try {
                    const data = new Uint8Array(event.target.result);
                    const workbook = XLSX.read(data, { type: 'array' });
                    const worksheet = workbook.Sheets[workbook.SheetNames[0]];
                    const json = XLSX.utils.sheet_to_json(worksheet, { header: 1 });
                    renderExcelData(json);
                } catch (err) {
                    alert('Ошибка при чтении Excel-файла.');
                }
            };
            reader.readAsArrayBuffer(file);
            e.target.value = '';
        });
    }

    function renderExcelData(data) {
        if (!dataContainer) return;
        dataContainer.innerHTML = '';
        if (!Array.isArray(data) || data.length <= 1) {
            if (emptyState) emptyState.style.display = 'block';
            return;
        }
        if (emptyState) emptyState.style.display = 'none';
        const headers = Array.isArray(data[0]) ? data[0] : [];
        for (let i = 1; i < data.length; i++) {
            const row = data[i];
            if (!Array.isArray(row) || row.length === 0) continue;
            let cardHtml = `<div class="bg-black/30 p-3 rounded-2xl border border-white/5 shadow-sm mb-2">`;
            row.forEach((cell, index) => {
                const headerName = headers[index] || `Колонка ${index + 1}`;
                if (cell !== undefined && cell !== null && cell !== '') {
                    cardHtml += `<div class="mb-1 last:mb-0 flex justify-between gap-4 border-b border-white/5 pb-1 last:border-0 last:pb-0"><span class="text-[11px] text-gray-500 font-bold uppercase tracking-wider">${escapeHtml(headerName)}</span><span class="text-xs text-gray-200 text-right font-medium">${escapeHtml(cell)}</span></div>`;
                }
            });
            cardHtml += `</div>`;
            dataContainer.innerHTML += cardHtml;
        }
    }
});

if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
        navigator.serviceWorker.register('./sw.js').catch((err) => console.error('SW register error', err));
    });
}
