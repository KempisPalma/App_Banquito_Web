import React from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { LayoutDashboard, Users, DollarSign, Gift, CreditCard, Receipt, Menu, X, Bell, Search, ChevronLeft, ChevronRight, Clock, Settings, Download, Upload, LogOut, Shield, FileText, Info, AlertTriangle, CheckCircle, AlertCircle, Database, Loader2 } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import clsx from 'clsx';
import { useBanquito } from '../context/BanquitoContext';
import { useNotifications } from '../hooks/useNotifications';

interface BackupSummary {
    exportDate: string | null;
    referenceName?: string | null;
    members: number;
    loans: number;
    weeklyPayments: number;
    monthlyFees: number;
    activities: number;
    expenses: number | null;
    users: number | null;
}

type RestoreModalState =
    | { stage: 'backup-form'; referenceName: string }
    | { stage: 'backup-success'; fileName: string; referenceName: string }
    | { stage: 'confirm'; fileName: string; data: Record<string, unknown>; summary: BackupSummary }
    | { stage: 'progress'; fileName: string; progress: number; statusText: string }
    | { stage: 'success'; fileName: string; summary: BackupSummary }
    | { stage: 'error'; title: string; message: string }
    | null;

const sanitizeReferenceSlug = (value: string): string => {
    return value
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9\s-_]/g, '')
        .replace(/[\s_]+/g, '-')
        .replace(/-+/g, '-')
        .replace(/^-|-$/g, '');
};

const buildBackupFilename = (date: Date, referenceName: string): string => {
    const yyyy = date.getFullYear();
    const mm = String(date.getMonth() + 1).padStart(2, '0');
    const dd = String(date.getDate()).padStart(2, '0');
    const hh = String(date.getHours()).padStart(2, '0');
    const min = String(date.getMinutes()).padStart(2, '0');
    const slug = sanitizeReferenceSlug(referenceName);
    const refPart = slug ? `-${slug}` : '';
    return `banquito-backup-${yyyy}-${mm}-${dd}-${hh}-${min}${refPart}.json`;
};

const Layout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
    const location = useLocation();
    const navigate = useNavigate();
    const { loans, members, users, currentUser, logout, activities, weeklyPayments, monthlyFees, memberActivities, expenses, isLoading, importBackup } = useBanquito();
    const { notifications, dueLoanNotifications, markAsRead, clearAll } = useNotifications();

    const [isMobileMenuOpen, setIsMobileMenuOpen] = React.useState(false);
    const [isSidebarCollapsed, setIsSidebarCollapsed] = React.useState(false);
    const [isNotificationOpen, setIsNotificationOpen] = React.useState(false);
    const [isSettingsOpen, setIsSettingsOpen] = React.useState(false);
    const [restoreModal, setRestoreModal] = React.useState<RestoreModalState>(null);
    const isRestoring = restoreModal?.stage === 'progress';
    const [searchQuery, setSearchQuery] = React.useState('');
    const [isSearchOpen, setIsSearchOpen] = React.useState(false);
    const [isProfileModalOpen, setIsProfileModalOpen] = React.useState(false);

    const navItems = [
        { path: '/', label: 'Dashboard', icon: LayoutDashboard, permission: null, visibleForSocio: true },
        { path: '/members', label: 'Socios', icon: Users, permission: 'manage_members', visibleForSocio: false },
        { path: '/payments', label: 'Pagos', icon: DollarSign, permission: null, visibleForSocio: true },
        { path: '/activities', label: 'Actividades', icon: Gift, permission: null, visibleForSocio: true },
        { path: '/loans', label: 'Préstamos', icon: CreditCard, permission: null, visibleForSocio: true },
        { path: '/expenses', label: 'Gastos', icon: Receipt, permission: null, visibleForSocio: true },
        { path: '/report', label: 'Reporte', icon: FileText, permission: 'view_reports', visibleForSocio: false },
        { path: '/admin/users', label: 'Usuarios', icon: Shield, permission: 'admin', visibleForSocio: false },
    ];

    // Filter nav items based on user role and permissions
    const filteredNavItems = navItems.filter(item => {
        if (!currentUser) return false;

        // If socio, only show items visibleForSocio
        if (currentUser.role === 'socio') {
            return item.visibleForSocio;
        }

        // For other roles (admin, tesorero), check permissions
        if (item.permission) {
            return currentUser.permissions?.includes(item.permission as any) || currentUser.role === 'admin';
        }

        return true;
    });

    const activeIndex = filteredNavItems.findIndex(item => item.path === location.pathname);

    // Search functionality
    const searchResults = React.useMemo(() => {
        if (!searchQuery.trim()) return [];

        const query = searchQuery.toLowerCase();
        const results: Array<{ type: string; title: string; subtitle: string; path: string; icon: any }> = [];

        // Search members
        members.forEach(member => {
            const firstAlias = member.aliases?.[0];
            if (member.name.toLowerCase().includes(query) || firstAlias?.toLowerCase().includes(query)) {
                results.push({
                    type: 'Socio',
                    title: member.name,
                    subtitle: firstAlias || member.phone || '',
                    path: '/members',
                    icon: Users
                });
            }
        });

        // Search loans
        loans.forEach(loan => {
            const member = loan.borrowerType === 'member' ? members.find(m => m.id === loan.memberId) : null;
            const borrowerName = loan.borrowerType === 'member' ? (member?.name || 'Socio Desconocido') : loan.clientName || '';

            if (borrowerName.toLowerCase().includes(query)) {
                results.push({
                    type: 'Préstamo',
                    title: borrowerName,
                    subtitle: `$${loan.amount.toFixed(2)} - ${loan.status}`,
                    path: '/loans',
                    icon: CreditCard
                });
            }
        });

        // Search activities
        activities.forEach(activity => {
            if (activity.name.toLowerCase().includes(query)) {
                results.push({
                    type: 'Actividad',
                    title: activity.name,
                    subtitle: new Date(activity.date).toLocaleDateString(),
                    path: '/activities',
                    icon: Gift
                });
            }
        });

        // Search expenses
        expenses.forEach(expense => {
            if (expense.description.toLowerCase().includes(query) || expense.category.toLowerCase().includes(query)) {
                results.push({
                    type: 'Gasto',
                    title: expense.description,
                    subtitle: `$${expense.amount.toFixed(2)} - ${expense.category}`,
                    path: '/expenses',
                    icon: Receipt
                });
            }
        });

        return results.slice(0, 8); // Limit to 8 results
    }, [searchQuery, members, loans, activities, expenses]);

    const handleSearchResultClick = (path: string) => {
        navigate(path);
        setSearchQuery('');
        setIsSearchOpen(false);
    };

    // Combine notifications
    const allNotifications = React.useMemo(() => {
        return [...dueLoanNotifications, ...notifications].sort((a, b) => {
            // Sort by Date DESC
            return new Date(b.date).getTime() - new Date(a.date).getTime();
        });
    }, [dueLoanNotifications, notifications]);

    const unreadCount = allNotifications.filter(n => !n.read).length;

    const getNotificationIcon = (type: string) => {
        switch (type) {
            case 'error': return <AlertCircle size={16} className="text-white" />;
            case 'warning': return <AlertTriangle size={16} className="text-white" />;
            case 'success': return <CheckCircle size={16} className="text-white" />;
            default: return <Info size={16} className="text-white" />;
        }
    };

    const getNotificationColor = (type: string) => {
        switch (type) {
            case 'error': return 'bg-red-500';
            case 'warning': return 'bg-amber-500';
            case 'success': return 'bg-green-500';
            default: return 'bg-blue-500';
        }
    };

    const handleLogout = () => {
        logout();
        navigate('/login');
    };

    const handleExportData = () => {
        setIsSettingsOpen(false);
        if (isLoading) {
            setRestoreModal({
                stage: 'error',
                title: 'Datos aún cargando',
                message: 'Espera unos segundos a que terminen de cargar todos los datos antes de crear la copia de seguridad.'
            });
            return;
        }

        setRestoreModal({
            stage: 'backup-form',
            referenceName: ''
        });
    };

    const handleConfirmCreateBackup = (e?: React.FormEvent) => {
        e?.preventDefault();
        if (restoreModal?.stage !== 'backup-form') return;

        const trimmedRef = restoreModal.referenceName.trim();
        const now = new Date();
        const fileName = buildBackupFilename(now, trimmedRef);

        const data = {
            backupVersion: 2,
            appName: 'Banquito App',
            referenceName: trimmedRef || null,
            exportDate: now.toISOString(),
            members,
            users,
            loans,
            weeklyPayments,
            monthlyFees,
            activities,
            memberActivities,
            expenses
        };

        const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = fileName;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);

        setRestoreModal({
            stage: 'backup-success',
            fileName,
            referenceName: trimmedRef
        });
    };

    const handleImportData = (event: React.ChangeEvent<HTMLInputElement>) => {
        const file = event.target.files?.[0];
        event.target.value = '';
        if (!file || isRestoring) return;

        const reader = new FileReader();
        reader.onload = (e) => {
            try {
                const parsed = JSON.parse(e.target?.result as string);
                if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
                    setRestoreModal({
                        stage: 'error',
                        title: 'Archivo no válido',
                        message: 'El archivo seleccionado no es una copia de seguridad válida de Banquito.'
                    });
                    return;
                }

                const keys = ['members', 'users', 'loans', 'weeklyPayments', 'monthlyFees', 'activities', 'memberActivities', 'expenses'];
                const hasBackupArrays = keys.some(key => Array.isArray(parsed[key]));
                if (!hasBackupArrays) {
                    setRestoreModal({
                        stage: 'error',
                        title: 'Respaldo incompleto',
                        message: 'El archivo JSON no contiene tablas reconocibles de Banquito.'
                    });
                    return;
                }

                const summary: BackupSummary = {
                    exportDate: parsed.exportDate ? new Date(parsed.exportDate).toLocaleString('es-EC') : null,
                    referenceName: typeof parsed.referenceName === 'string' && parsed.referenceName.trim() ? parsed.referenceName.trim() : null,
                    members: Array.isArray(parsed.members) ? parsed.members.length : 0,
                    loans: Array.isArray(parsed.loans) ? parsed.loans.length : 0,
                    weeklyPayments: Array.isArray(parsed.weeklyPayments) ? parsed.weeklyPayments.length : 0,
                    monthlyFees: Array.isArray(parsed.monthlyFees) ? parsed.monthlyFees.length : 0,
                    activities: Array.isArray(parsed.activities) ? parsed.activities.length : 0,
                    expenses: Array.isArray(parsed.expenses) ? parsed.expenses.length : null,
                    users: Array.isArray(parsed.users) ? parsed.users.length : null,
                };

                setRestoreModal({
                    stage: 'confirm',
                    fileName: file.name,
                    data: parsed as Record<string, unknown>,
                    summary
                });
            } catch {
                setRestoreModal({
                    stage: 'error',
                    title: 'Error al leer el archivo',
                    message: 'No se pudo interpretar el archivo seleccionado. Verifica que sea un .json válido.'
                });
            }
        };
        reader.readAsText(file);
        setIsSettingsOpen(false);
    };

    const handleConfirmRestore = async () => {
        if (restoreModal?.stage !== 'confirm') return;
        const { fileName, data, summary } = restoreModal;

        setRestoreModal({
            stage: 'progress',
            fileName,
            progress: 18,
            statusText: 'Preparando y enviando copia de seguridad al servidor...'
        });

        const stepTimers = [
            window.setTimeout(() => {
                setRestoreModal(prev => prev?.stage === 'progress'
                    ? { ...prev, progress: 52, statusText: 'Sincronizando socios, préstamos y pagos en Supabase...' }
                    : prev
                );
            }, 650),
            window.setTimeout(() => {
                setRestoreModal(prev => prev?.stage === 'progress'
                    ? { ...prev, progress: 82, statusText: 'Verificando actividades, gastos y estado final...' }
                    : prev
                );
            }, 1600),
            window.setTimeout(() => {
                setRestoreModal(prev => prev?.stage === 'progress'
                    ? { ...prev, progress: 92, statusText: 'Finalizando restauración y recargando datos...' }
                    : prev
                );
            }, 3000)
        ];

        try {
            const result = await importBackup(data);
            stepTimers.forEach(t => window.clearTimeout(t));

            if (result.success) {
                setRestoreModal({
                    stage: 'progress',
                    fileName,
                    progress: 100,
                    statusText: '¡Restauración completada!'
                });
                window.setTimeout(() => {
                    setRestoreModal({ stage: 'success', fileName, summary });
                }, 320);
            } else {
                setRestoreModal({
                    stage: 'error',
                    title: 'Error al restaurar la copia',
                    message: result.error || 'No se pudo completar la restauración. Verifica la conexión con el servidor.'
                });
            }
        } catch {
            stepTimers.forEach(t => window.clearTimeout(t));
            setRestoreModal({
                stage: 'error',
                title: 'Error de conexión',
                message: 'Ocurrió un problema de red al intentar restaurar la copia de seguridad.'
            });
        }
    };

    // Profile Modal Component
    const ProfileModal = ({ onClose }: { onClose: () => void }) => {
        const { currentUser, members, updateMember } = useBanquito();

        console.log('Current User:', currentUser);
        console.log('Members:', members);

        const linkedMember = currentUser?.memberId
            ? members.find(m => m.id === currentUser.memberId)
            : null;

        console.log('Linked Member:', linkedMember);

        const [formData, setFormData] = React.useState({
            name: currentUser?.name || '',
            phone: linkedMember?.phone || '',
            username: currentUser?.username || '',
            password: currentUser?.password || ''
        });
        const [showPassword, setShowPassword] = React.useState(false);
        const [isSaving, setIsSaving] = React.useState(false);

        const handleSave = async (e: React.FormEvent) => {
            e.preventDefault();
            if (!currentUser) return;
            setIsSaving(true);

            try {
                // 1. Update User Record
                const userRes = await fetch(`${import.meta.env.VITE_API_URL || 'http://localhost:3001'}/api/users/${currentUser.id}`, {
                    method: 'PUT',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        ...currentUser,
                        name: formData.name,
                        username: formData.username,
                        password: formData.password
                    })
                });

                if (!userRes.ok) throw new Error('Error al actualizar usuario');

                // 2. Update Member Record (Phone) if linked
                if (linkedMember && formData.phone !== linkedMember.phone) {
                    await updateMember(linkedMember.id, {
                        ...linkedMember,
                        phone: formData.phone
                    });
                }

                alert('Perfil actualizado correctamente. Por favor recarga la página para ver los cambios reflejados.');
                onClose();
                window.location.reload();
            } catch (error) {
                console.error(error);
                alert('Error al guardar los cambios.');
            } finally {
                setIsSaving(false);
            }
        };

        return (
            <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
                <motion.div
                    initial={{ opacity: 0, scale: 0.95 }}
                    animate={{ opacity: 1, scale: 1 }}
                    className="bg-white rounded-2xl w-full max-w-md overflow-hidden shadow-2xl"
                >
                    <div className="p-6 border-b border-slate-100 flex justify-between items-center">
                        <h2 className="text-xl font-bold text-slate-800">Perfil de Usuario</h2>
                        <button onClick={onClose} className="p-2 hover:bg-slate-100 rounded-full transition-colors">
                            <X size={20} className="text-slate-500" />
                        </button>
                    </div>

                    <form onSubmit={handleSave} className="p-6 space-y-4">
                        {/* Read-Only Info */}
                        <div className="grid grid-cols-2 gap-4">
                            <div className="space-y-1">
                                <label className="text-xs font-semibold text-slate-500 uppercase">Cédula</label>
                                <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg text-slate-600 font-medium text-sm">
                                    {linkedMember?.cedula || 'N/A'}
                                </div>
                            </div>
                            <div className="space-y-1">
                                <label className="text-xs font-semibold text-slate-500 uppercase">Rol</label>
                                <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg text-slate-600 font-medium text-sm capitalize">
                                    {currentUser?.role || 'Usuario'}
                                </div>
                            </div>
                        </div>

                        {/* Editable Fields */}
                        <div className="space-y-2">
                            <label className="text-sm font-semibold text-slate-700">Nombre Completo</label>
                            <div className="relative">
                                <Users size={18} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                                <input
                                    type="text"
                                    value={formData.name}
                                    readOnly
                                    className="w-full pl-10 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-600 cursor-not-allowed"
                                />
                            </div>
                        </div>

                        <div className="space-y-2">
                            <label className="text-sm font-semibold text-slate-700">Número Celular</label>
                            <input
                                type="text"
                                value={formData.phone}
                                onChange={e => {
                                    const val = e.target.value.replace(/\D/g, '');
                                    if (val.length <= 10) setFormData({ ...formData, phone: val });
                                }}
                                className="w-full px-4 py-2 border border-slate-200 rounded-xl focus:ring-2 focus:ring-primary-500/20 focus:border-primary-500 outline-none transition-all"
                                placeholder="099..."
                            />
                        </div>

                        <div className="space-y-2">
                            <label className="text-sm font-semibold text-slate-700">Usuario</label>
                            <input
                                type="text"
                                value={formData.username}
                                onChange={e => setFormData({ ...formData, username: e.target.value })} // Careful with unique constraint, but API handles it
                                className="w-full px-4 py-2 border border-slate-200 rounded-xl focus:ring-2 focus:ring-primary-500/20 focus:border-primary-500 outline-none transition-all"
                                required
                            />
                        </div>

                        <div className="space-y-2">
                            <label className="text-sm font-semibold text-slate-700">Contraseña</label>
                            <div className="relative">
                                <input
                                    type={showPassword ? "text" : "password"}
                                    value={formData.password}
                                    onChange={e => setFormData({ ...formData, password: e.target.value })}
                                    className="w-full px-4 py-2 border border-slate-200 rounded-xl focus:ring-2 focus:ring-primary-500/20 focus:border-primary-500 outline-none transition-all"
                                    required
                                />
                                <button
                                    type="button"
                                    onClick={() => setShowPassword(!showPassword)}
                                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-primary-600"
                                >
                                    {showPassword ? "Ocultar" : "Mostrar"}
                                </button>
                            </div>
                        </div>

                        <div className="pt-4 flex gap-3">
                            <button
                                type="button"
                                onClick={onClose}
                                className="flex-1 px-4 py-2.5 bg-slate-100 text-slate-700 font-semibold rounded-xl hover:bg-slate-200 transition-colors"
                            >
                                Cancelar
                            </button>
                            <button
                                type="submit"
                                disabled={isSaving}
                                className="flex-1 px-4 py-2.5 bg-primary-600 text-white font-bold rounded-xl hover:bg-primary-700 transition-colors shadow-lg shadow-primary-500/30 disabled:opacity-50"
                            >
                                {isSaving ? 'Guardando...' : 'Guardar Cambios'}
                            </button>
                        </div>
                    </form>
                </motion.div>
            </div>
        );
    };

    return (
        <div className="flex h-screen bg-slate-50 overflow-hidden font-sans text-slate-900">
            {/* Background Gradients */}
            <div className="absolute inset-0 bg-gradient-to-br from-primary-50 via-white to-purple-50 opacity-60" />
            <div className="absolute top-0 right-0 w-96 h-96 bg-primary-200 rounded-full filter blur-3xl opacity-20 animate-blob" />
            <div className="absolute bottom-0 left-0 w-96 h-96 bg-purple-200 rounded-full filter blur-3xl opacity-20 animate-blob animation-delay-2000" />

            {/* Profile Modal */}
            <AnimatePresence>
                {isProfileModalOpen && <ProfileModal onClose={() => setIsProfileModalOpen(false)} />}
            </AnimatePresence>

            {/* Desktop Sidebar */}
            <motion.aside
                layout
                initial={false}
                animate={{
                    width: isSidebarCollapsed ? 80 : 288,
                    borderRadius: isSidebarCollapsed ? 50 : 24,
                    left: isSidebarCollapsed ? 24 : 16,
                    top: isSidebarCollapsed ? "50%" : 16,
                    y: isSidebarCollapsed ? "-50%" : 0,
                    height: isSidebarCollapsed ? "auto" : "calc(100vh - 32px)"
                }}
                transition={{ type: "spring", stiffness: 300, damping: 30 }}
                className={clsx(
                    "hidden md:flex flex-col z-30 bg-white/90 backdrop-blur-xl shadow-2xl shadow-slate-200/50 border border-white/20 fixed",
                    !isSidebarCollapsed && "bottom-4"
                )}
            >
                <button
                    onClick={() => setIsSidebarCollapsed(!isSidebarCollapsed)}
                    className={clsx(
                        "absolute w-6 h-6 rounded-full bg-white border border-slate-200 shadow-md flex items-center justify-center text-slate-600 hover:bg-slate-50 transition-colors z-30",
                        isSidebarCollapsed ? "left-1/2 -translate-x-1/2 -bottom-3" : "-right-3 top-8"
                    )}
                    title={isSidebarCollapsed ? "Expandir" : "Contraer"}
                >
                    {isSidebarCollapsed ? <ChevronRight size={14} className="rotate-90" /> : <ChevronLeft size={14} />}
                </button>

                {!isSidebarCollapsed && (
                    <motion.div
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        className="p-8 flex items-center space-x-3"
                    >
                        <div className="w-10 h-10 bg-gradient-to-br from-primary-600 to-purple-600 rounded-xl flex items-center justify-center shadow-lg shadow-primary-500/30">
                            <DollarSign className="text-white" size={24} />
                        </div>
                        <span className="text-2xl font-bold bg-clip-text text-transparent bg-gradient-to-r from-slate-800 to-slate-600">
                            Banquito
                        </span>
                    </motion.div>
                )}

                {isSidebarCollapsed && (
                    <motion.div
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        className="py-8 flex justify-center"
                    >
                        <div className="w-10 h-10 bg-gradient-to-br from-primary-600 to-purple-600 rounded-xl flex items-center justify-center shadow-lg shadow-primary-500/30">
                            <DollarSign className="text-white" size={24} />
                        </div>
                    </motion.div>
                )}

                <nav className={clsx("flex-1 px-4 space-y-2 overflow-y-auto scrollbar-hide", isSidebarCollapsed ? "mt-4" : "mt-8")}>
                    {filteredNavItems.map((item, index) => {
                        const isActive = index === activeIndex;

                        // Personalizar nombres para usuarios socio
                        let displayLabel = item.label;
                        if (currentUser?.role === 'socio') {
                            if (item.path === '/payments') displayLabel = 'Mis Pagos';
                            else if (item.path === '/loans') displayLabel = 'Mis Préstamos';
                            else if (item.path === '/activities') displayLabel = 'Mis Actividades';
                        }

                        return (
                            <Link
                                key={item.path}
                                to={item.path}
                                className="block relative group"
                            >
                                {isActive && (
                                    <motion.div
                                        layoutId="activeTab"
                                        className={clsx(
                                            "absolute inset-0 bg-gradient-to-r from-primary-50 to-purple-50 rounded-xl",
                                            isSidebarCollapsed && "hidden" // Hide standard background in collapsed mode
                                        )}
                                        initial={false}
                                        transition={{ type: "spring", stiffness: 300, damping: 30 }}
                                    />
                                )}

                                {/* Collapsed Mode Active Indicator (Liquid Ball) */}
                                {isSidebarCollapsed && isActive && (
                                    <motion.div
                                        layoutId="activeBall"
                                        className="absolute left-1/2 -translate-x-1/2 top-1/2 -translate-y-1/2 w-12 h-12 bg-primary-100 rounded-full z-0"
                                        transition={{ type: "spring", stiffness: 300, damping: 30 }}
                                    >
                                        <div className="absolute top-2 right-3 w-2 h-2 bg-white/40 rounded-full blur-[1px]" />
                                    </motion.div>
                                )}

                                <div className={clsx(
                                    "relative z-10 flex items-center transition-colors duration-200",
                                    isSidebarCollapsed ? "justify-center py-4" : "px-4 py-3",
                                    isActive ? "text-primary-700 font-semibold" : "text-slate-500 group-hover:text-slate-700"
                                )}>
                                    <item.icon size={22} className={clsx(isActive && "text-primary-600")} />
                                    {!isSidebarCollapsed && (
                                        <span className="ml-3">{displayLabel}</span>
                                    )}
                                </div>
                            </Link>
                        );
                    })}
                </nav>

                {/* User Profile Section - Clickable */}
                <div
                    onClick={() => setIsProfileModalOpen(true)}
                    className={clsx(
                        "mt-auto border-t border-slate-100 bg-slate-50/50 cursor-pointer hover:bg-slate-100 transition-colors group",
                        isSidebarCollapsed ? "p-4 flex justify-center" : "p-6"
                    )}>
                    {currentUser && (
                        <div className={clsx("flex items-center", isSidebarCollapsed ? "justify-center" : "space-x-3")}>
                            <div className="w-10 h-10 rounded-full bg-gradient-to-br from-slate-700 to-slate-900 flex items-center justify-center text-white font-bold shadow-md group-hover:scale-105 transition-transform">
                                {currentUser.username.charAt(0).toUpperCase()}
                            </div>
                            {!isSidebarCollapsed && (
                                <div className="flex-1 min-w-0">
                                    <p className="text-sm font-bold text-slate-800 truncate group-hover:text-primary-700 transition-colors">{currentUser.username}</p>
                                    <p className="text-xs text-slate-500 truncate capitalize">{currentUser.role}</p>
                                </div>
                            )}
                            {!isSidebarCollapsed && (
                                <button
                                    onClick={(e) => { e.stopPropagation(); handleLogout(); }}
                                    className="p-2 text-slate-400 hover:text-red-500 transition-colors rounded-lg hover:bg-red-50"
                                    title="Cerrar Sesión"
                                >
                                    <LogOut size={18} />
                                </button>
                            )}
                        </div>
                    )}
                </div>
            </motion.aside>

            {/* Mobile Menu Button */}
            <button
                onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
                className="md:hidden fixed top-4 left-4 z-50 p-3 rounded-xl bg-white shadow-lg text-slate-700"
            >
                {isMobileMenuOpen ? <X size={24} /> : <Menu size={24} />}
            </button>

            {/* Mobile Menu */}
            <AnimatePresence>
                {isMobileMenuOpen && (
                    <motion.div
                        initial={{ x: '-100%' }}
                        animate={{ x: 0 }}
                        exit={{ x: '-100%' }}
                        transition={{ type: 'tween' }}
                        className="md:hidden fixed inset-y-0 left-0 w-72 bg-slate-900 z-40 p-6"
                    >
                        <div className="flex items-center space-x-3 mb-10 text-white">
                            <DollarSign size={24} />
                            <span className="text-xl font-bold">Banquito</span>
                        </div>
                        <nav className="space-y-2">
                            {filteredNavItems.map((item) => (
                                <Link
                                    key={item.path}
                                    to={item.path}
                                    onClick={() => setIsMobileMenuOpen(false)}
                                    className={clsx(
                                        "flex items-center px-4 py-3 rounded-xl transition-colors",
                                        location.pathname === item.path
                                            ? "bg-primary-600 text-white"
                                            : "text-slate-400 hover:bg-slate-800 hover:text-white"
                                    )}
                                >
                                    <item.icon size={20} className="mr-3" />
                                    {item.label}
                                </Link>
                            ))}
                            <button
                                onClick={handleLogout}
                                className="w-full flex items-center px-4 py-3 rounded-xl text-slate-400 hover:bg-slate-800 hover:text-white transition-colors mt-8"
                            >
                                <LogOut size={20} className="mr-3" />
                                Cerrar Sesión
                            </button>
                        </nav>
                    </motion.div>
                )}
            </AnimatePresence>

            {/* Main Content */}
            <motion.div
                layout
                className={clsx(
                    "flex-1 flex flex-col overflow-hidden relative z-10",
                    isSidebarCollapsed ? "md:ml-32" : "md:ml-80"
                )}
            >
                {/* Top Bar */}
                <header className="h-20 px-4 md:px-8 flex items-center justify-between gap-4">
                    <div className="relative flex-1 md:flex-none md:w-96">
                        <div className="flex items-center bg-white/80 backdrop-blur-md px-4 py-2 rounded-2xl shadow-sm border border-slate-200/60 w-full">
                            <Search className="text-slate-400 mr-3 flex-shrink-0" size={20} />
                            <input
                                type="text"
                                placeholder="Buscar..."
                                value={searchQuery}
                                onChange={(e) => {
                                    setSearchQuery(e.target.value);
                                    setIsSearchOpen(e.target.value.length > 0);
                                }}
                                onFocus={() => setIsSearchOpen(searchQuery.length > 0)}
                                className="bg-transparent border-none outline-none text-slate-700 placeholder-slate-400 w-full min-w-0"
                            />
                        </div>

                        {/* Search Results Dropdown */}
                        <AnimatePresence>
                            {isSearchOpen && searchResults.length > 0 && (
                                <>
                                    <motion.div
                                        initial={{ opacity: 0 }}
                                        animate={{ opacity: 1 }}
                                        exit={{ opacity: 0 }}
                                        onClick={() => setIsSearchOpen(false)}
                                        className="fixed inset-0 z-30"
                                    />
                                    <motion.div
                                        initial={{ opacity: 0, y: -10 }}
                                        animate={{ opacity: 1, y: 0 }}
                                        exit={{ opacity: 0, y: -10 }}
                                        className="absolute top-full mt-2 w-full bg-white rounded-2xl shadow-2xl border border-slate-100 z-40 overflow-hidden"
                                    >
                                        <div className="max-h-96 overflow-y-auto">
                                            {searchResults.map((result, index) => (
                                                <button
                                                    key={index}
                                                    onClick={() => handleSearchResultClick(result.path)}
                                                    className="w-full flex items-center gap-3 px-4 py-3 hover:bg-slate-50 transition-colors text-left border-b border-slate-50 last:border-b-0"
                                                >
                                                    <div className="w-10 h-10 rounded-xl bg-primary-50 flex items-center justify-center text-primary-600">
                                                        <result.icon size={20} />
                                                    </div>
                                                    <div className="flex-1 min-w-0">
                                                        <div className="flex items-center gap-2">
                                                            <span className="text-xs font-medium text-slate-400 uppercase">{result.type}</span>
                                                        </div>
                                                        <p className="font-semibold text-slate-900 truncate">{result.title}</p>
                                                        {result.subtitle && (
                                                            <p className="text-sm text-slate-500 truncate">{result.subtitle}</p>
                                                        )}
                                                    </div>
                                                    <ChevronRight size={16} className="text-slate-400" />
                                                </button>
                                            ))}
                                        </div>
                                    </motion.div>
                                </>
                            )}
                        </AnimatePresence>
                    </div>

                    <div className="flex items-center space-x-4">
                        <div className="relative">
                            <button
                                onClick={() => setIsNotificationOpen(!isNotificationOpen)}
                                className="p-3 bg-white/80 backdrop-blur-md rounded-xl shadow-sm border border-slate-200/60 text-slate-600 hover:text-primary-600 transition-colors relative"
                            >
                                <Bell size={20} />
                                {unreadCount > 0 && (
                                    <span className="absolute top-2 right-2 w-2.5 h-2.5 bg-red-500 rounded-full border-2 border-white"></span>
                                )}
                            </button>
                        </div>

                        {currentUser && currentUser.role !== 'socio' && (
                            <div className="relative">
                                <button
                                    onClick={() => setIsSettingsOpen(!isSettingsOpen)}
                                    className="p-3 bg-white/80 backdrop-blur-md rounded-xl shadow-sm border border-slate-200/60 text-slate-600 hover:text-primary-600 transition-colors"
                                >
                                    <Settings size={20} />
                                </button>
                            </div>
                        )}
                    </div>
                </header>

                {/* Settings Dropdown */}
                <AnimatePresence>
                    {isSettingsOpen && (
                        <>
                            <motion.div
                                initial={{ opacity: 0 }}
                                animate={{ opacity: 1 }}
                                exit={{ opacity: 0 }}
                                onClick={() => setIsSettingsOpen(false)}
                                className="fixed inset-0 z-40"
                            />
                            <motion.div
                                initial={{ opacity: 0, y: 10, scale: 0.95 }}
                                animate={{ opacity: 1, y: 0, scale: 1 }}
                                exit={{ opacity: 0, y: 10, scale: 0.95 }}
                                className="absolute top-20 right-8 w-72 bg-white rounded-2xl shadow-2xl border border-slate-100 z-50 overflow-hidden"
                            >
                                <div className="p-4 border-b border-slate-100">
                                    <h3 className="font-bold text-slate-800">Configuración</h3>
                                </div>
                                <div className="p-2 space-y-1">
                                    <button
                                        onClick={handleExportData}
                                        disabled={isRestoring}
                                        className="w-full flex items-center px-3.5 py-2.5 rounded-xl text-left text-slate-700 hover:bg-slate-50 hover:text-primary-600 transition-colors disabled:opacity-50"
                                    >
                                        <Download size={18} className="mr-3 shrink-0 text-indigo-500" />
                                        <div>
                                            <div className="text-sm font-semibold leading-tight">Crear Copia de Seguridad</div>
                                            <div className="text-[11px] text-slate-400">Descargar respaldo completo (.json)</div>
                                        </div>
                                    </button>
                                    <label className={clsx(
                                        "w-full flex items-center px-3.5 py-2.5 rounded-xl text-left text-slate-700 hover:bg-slate-50 hover:text-primary-600 transition-colors",
                                        isRestoring ? "opacity-50 cursor-wait pointer-events-none" : "cursor-pointer"
                                    )}>
                                        <Upload size={18} className="mr-3 shrink-0 text-emerald-600" />
                                        <div>
                                            <div className="text-sm font-semibold leading-tight">
                                                {isRestoring ? 'Restaurando copia...' : 'Restaurar Copia de Seguridad'}
                                            </div>
                                            <div className="text-[11px] text-slate-400">Recuperar datos desde archivo .json</div>
                                        </div>
                                        <input type="file" accept=".json" onChange={handleImportData} disabled={isRestoring} className="hidden" />
                                    </label>
                                </div>
                            </motion.div>
                        </>
                    )}
                </AnimatePresence>

                {/* Notifications Dropdown */}
                <AnimatePresence>
                    {isNotificationOpen && (
                        <>
                            <motion.div
                                initial={{ opacity: 0 }}
                                animate={{ opacity: 1 }}
                                exit={{ opacity: 0 }}
                                onClick={() => setIsNotificationOpen(false)}
                                className="fixed inset-0 z-40"
                            />
                            <motion.div
                                initial={{ opacity: 0, y: 10, scale: 0.95 }}
                                animate={{ opacity: 1, y: 0, scale: 1 }}
                                exit={{ opacity: 0, y: 10, scale: 0.95 }}
                                className="absolute top-20 right-24 w-80 sm:w-96 bg-white rounded-2xl shadow-2xl border border-slate-100 z-50 overflow-hidden"
                            >
                                <div className="p-4 border-b border-slate-100 flex justify-between items-center bg-slate-50/50">
                                    <h3 className="font-bold text-slate-800">Notificaciones</h3>
                                    <div className="flex items-center gap-2">
                                        <span className="bg-primary-100 text-primary-700 text-xs font-bold px-2 py-1 rounded-full">
                                            {unreadCount}
                                        </span>
                                        {allNotifications.length > 0 && (
                                            <button
                                                onClick={clearAll}
                                                className="text-xs text-slate-400 hover:text-red-500 transition-colors"
                                            >
                                                Borrar todo
                                            </button>
                                        )}
                                    </div>
                                </div>
                                <div className="max-h-[32rem] overflow-y-auto">
                                    {allNotifications.length === 0 ? (
                                        <div className="p-8 text-center text-slate-400">
                                            <Bell size={32} className="mx-auto mb-3 opacity-50" />
                                            <p className="text-sm">No hay notificaciones nuevas</p>
                                        </div>
                                    ) : (
                                        <div className="divide-y divide-slate-50">
                                            {allNotifications.map((notification) => (
                                                <div
                                                    key={notification.id}
                                                    onClick={() => !notification.read && markAsRead(notification.id)}
                                                    className={clsx(
                                                        "p-4 hover:bg-slate-50 transition-colors cursor-default relative",
                                                        !notification.read ? "bg-primary-50/30" : ""
                                                    )}
                                                >
                                                    <div className="flex items-start gap-4">
                                                        <div className={clsx(
                                                            "w-10 h-10 rounded-full flex items-center justify-center flex-shrink-0 shadow-sm",
                                                            getNotificationColor(notification.type)
                                                        )}>
                                                            {getNotificationIcon(notification.type)}
                                                        </div>
                                                        <div className="flex-1 min-w-0">
                                                            <div className="flex justify-between items-start mb-1">
                                                                <h4 className="font-bold text-sm text-slate-800">{notification.title}</h4>
                                                                {!notification.read && (
                                                                    <span className="w-2 h-2 bg-primary-500 rounded-full"></span>
                                                                )}
                                                            </div>
                                                            <p className="text-sm text-slate-600 leading-snug mb-2">{notification.message}</p>
                                                            <p className="text-xs text-slate-400 flex items-center">
                                                                <Clock size={10} className="mr-1" />
                                                                {new Date(notification.date).toLocaleString()}
                                                            </p>

                                                            {notification.link && (
                                                                <button
                                                                    onClick={(e) => {
                                                                        e.stopPropagation();
                                                                        markAsRead(notification.id);
                                                                        navigate(notification.link!);
                                                                        setIsNotificationOpen(false);
                                                                    }}
                                                                    className="mt-2 text-xs font-semibold text-primary-600 hover:text-primary-800 transition-colors flex items-center"
                                                                >
                                                                    Ver detalles <ChevronRight size={12} className="ml-1" />
                                                                </button>
                                                            )}
                                                        </div>
                                                    </div>
                                                </div>
                                            ))}
                                        </div>
                                    )}
                                </div>
                            </motion.div>
                        </>
                    )}
                </AnimatePresence>

                <AnimatePresence>
                    {restoreModal && (
                        <>
                            <motion.div
                                initial={{ opacity: 0 }}
                                animate={{ opacity: 1 }}
                                exit={{ opacity: 0 }}
                                onClick={() => {
                                    if (restoreModal.stage !== 'progress') {
                                        setRestoreModal(null);
                                    }
                                }}
                                className="fixed inset-0 bg-slate-900/45 backdrop-blur-sm z-[70]"
                            />
                            <motion.div
                                initial={{ opacity: 0, scale: 0.94, y: 16 }}
                                animate={{ opacity: 1, scale: 1, y: 0 }}
                                exit={{ opacity: 0, scale: 0.94, y: 16 }}
                                transition={{ type: 'spring', duration: 0.35, bounce: 0.18 }}
                                className="fixed inset-0 z-[70] flex items-center justify-center p-4 pointer-events-none"
                            >
                                <div className="bg-white rounded-3xl shadow-2xl border border-slate-100 w-full max-w-lg overflow-hidden pointer-events-auto">
                                    {restoreModal.stage === 'backup-form' && (
                                        <form onSubmit={handleConfirmCreateBackup}>
                                            <div className="px-6 pt-6 pb-5 bg-gradient-to-br from-indigo-50 via-white to-blue-50/70 border-b border-slate-100">
                                                <div className="flex items-start justify-between gap-4">
                                                    <div className="flex items-center gap-3.5">
                                                        <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-indigo-500 to-blue-600 flex items-center justify-center text-white shadow-lg shadow-indigo-500/25 shrink-0">
                                                            <Download size={24} />
                                                        </div>
                                                        <div>
                                                            <h3 className="text-lg font-extrabold text-slate-900 leading-tight">
                                                                Crear Copia de Seguridad
                                                            </h3>
                                                            <p className="text-xs text-slate-500 mt-1">
                                                                Agrega un nombre de referencia para identificar por qué hiciste este respaldo.
                                                            </p>
                                                        </div>
                                                    </div>
                                                    <button
                                                        type="button"
                                                        onClick={() => setRestoreModal(null)}
                                                        className="p-1.5 rounded-full text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors"
                                                    >
                                                        <X size={18} />
                                                    </button>
                                                </div>
                                            </div>

                                            <div className="p-6 space-y-4">
                                                <div>
                                                    <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                                                        Nombre de referencia (opcional)
                                                    </label>
                                                    <input
                                                        type="text"
                                                        autoFocus
                                                        maxLength={60}
                                                        value={restoreModal.referenceName}
                                                        onChange={(e) => setRestoreModal({ stage: 'backup-form', referenceName: e.target.value })}
                                                        placeholder="Ej: cierre diciembre, antes de editar préstamos"
                                                        className="w-full px-4 py-2.5 rounded-xl border border-slate-200 bg-slate-50/70 text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/25 focus:border-indigo-500 transition-all"
                                                    />
                                                </div>

                                                <div className="bg-slate-50 border border-slate-200/80 rounded-2xl p-3.5">
                                                    <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider mb-1">
                                                        Nombre del archivo que se descargará
                                                    </p>
                                                    <p className="text-xs font-mono font-semibold text-indigo-700 break-all">
                                                        {buildBackupFilename(new Date(), restoreModal.referenceName)}
                                                    </p>
                                                </div>

                                                <div className="grid grid-cols-4 gap-2 text-center">
                                                    {[
                                                        { label: 'Socios', value: members.length },
                                                        { label: 'Préstamos', value: loans.length },
                                                        { label: 'Pagos', value: weeklyPayments.length + monthlyFees.length },
                                                        { label: 'Gastos', value: expenses.length },
                                                    ].map(item => (
                                                        <div key={item.label} className="bg-indigo-50/60 border border-indigo-100 rounded-xl px-2 py-2">
                                                            <p className="text-[10px] font-medium text-indigo-600">{item.label}</p>
                                                            <p className="text-sm font-extrabold text-indigo-950 tabular-nums">{item.value}</p>
                                                        </div>
                                                    ))}
                                                </div>

                                                <div className="flex items-center justify-end gap-2.5 pt-1">
                                                    <button
                                                        type="button"
                                                        onClick={() => setRestoreModal(null)}
                                                        className="px-4 py-2.5 rounded-xl text-sm font-semibold text-slate-600 hover:bg-slate-100 transition-colors"
                                                    >
                                                        Cancelar
                                                    </button>
                                                    <button
                                                        type="submit"
                                                        className="px-5 py-2.5 rounded-xl text-sm font-bold text-white bg-gradient-to-r from-indigo-600 to-blue-600 hover:from-indigo-500 hover:to-blue-500 shadow-lg shadow-indigo-500/25 transition-all flex items-center gap-2"
                                                    >
                                                        <Download size={16} />
                                                        Descargar Copia (.json)
                                                    </button>
                                                </div>
                                            </div>
                                        </form>
                                    )}

                                    {restoreModal.stage === 'backup-success' && (
                                        <div className="p-7 text-center space-y-5">
                                            <div className="mx-auto w-16 h-16 rounded-2xl bg-gradient-to-br from-indigo-500 to-blue-600 flex items-center justify-center text-white shadow-xl shadow-indigo-500/30">
                                                <CheckCircle size={32} />
                                            </div>
                                            <div>
                                                <h3 className="text-2xl font-black text-slate-900 tracking-tight">
                                                    ¡Copia de Seguridad Creada!
                                                </h3>
                                                {restoreModal.referenceName && (
                                                    <p className="text-xs font-semibold text-indigo-600 mt-1">
                                                        Referencia: {restoreModal.referenceName}
                                                    </p>
                                                )}
                                                <p className="text-xs font-mono text-slate-500 bg-slate-50 border border-slate-200/80 rounded-xl px-3 py-2 mt-3 break-all">
                                                    {restoreModal.fileName}
                                                </p>
                                            </div>
                                            <button
                                                onClick={() => setRestoreModal(null)}
                                                className="w-full py-2.5 px-5 rounded-2xl text-sm font-bold text-white bg-slate-900 hover:bg-slate-800 transition-colors"
                                            >
                                                Aceptar
                                            </button>
                                        </div>
                                    )}

                                    {restoreModal.stage === 'confirm' && (
                                        <>
                                            <div className="px-6 pt-6 pb-5 bg-gradient-to-br from-indigo-50 via-white to-emerald-50/70 border-b border-slate-100">
                                                <div className="flex items-start justify-between gap-4">
                                                    <div className="flex items-center gap-3.5">
                                                        <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-indigo-500 to-violet-600 flex items-center justify-center text-white shadow-lg shadow-indigo-500/25 shrink-0">
                                                            <Database size={24} />
                                                        </div>
                                                        <div>
                                                            <h3 className="text-lg font-extrabold text-slate-900 leading-tight">
                                                                Restaurar Copia de Seguridad
                                                            </h3>
                                                            <p className="text-xs text-slate-500 mt-1 break-all">
                                                                Archivo: <span className="font-semibold text-slate-700">{restoreModal.fileName}</span>
                                                            </p>
                                                            {restoreModal.summary.referenceName && (
                                                                <p className="text-[11px] text-emerald-700 font-semibold mt-0.5">
                                                                    Referencia: {restoreModal.summary.referenceName}
                                                                </p>
                                                            )}
                                                            {restoreModal.summary.exportDate && (
                                                                <p className="text-[11px] text-indigo-600 font-medium mt-0.5">
                                                                    Creada el {restoreModal.summary.exportDate}
                                                                </p>
                                                            )}
                                                        </div>
                                                    </div>
                                                    <button
                                                        onClick={() => setRestoreModal(null)}
                                                        className="p-1.5 rounded-full text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors"
                                                    >
                                                        <X size={18} />
                                                    </button>
                                                </div>
                                            </div>

                                            <div className="p-6 space-y-4">
                                                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                                                    {[
                                                        { label: 'Socios', value: restoreModal.summary.members },
                                                        { label: 'Préstamos', value: restoreModal.summary.loans },
                                                        { label: 'Pagos Sem.', value: restoreModal.summary.weeklyPayments },
                                                        { label: 'Rifas Mens.', value: restoreModal.summary.monthlyFees },
                                                        { label: 'Actividades', value: restoreModal.summary.activities },
                                                        { label: 'Gastos', value: restoreModal.summary.expenses === null ? 'Sin cambios' : restoreModal.summary.expenses },
                                                    ].map(item => (
                                                        <div key={item.label} className="bg-slate-50 border border-slate-200/70 rounded-xl px-3 py-2">
                                                            <p className="text-[11px] font-medium text-slate-500">{item.label}</p>
                                                            <p className="text-sm font-bold text-slate-800 mt-0.5">{item.value}</p>
                                                        </div>
                                                    ))}
                                                </div>

                                                <div className="flex items-start gap-2.5 p-3.5 rounded-2xl bg-amber-50/90 border border-amber-200/70 text-amber-900 text-xs leading-relaxed">
                                                    <AlertTriangle size={16} className="text-amber-600 shrink-0 mt-0.5" />
                                                    <span>
                                                        Se restaurarán las tablas incluidas en este respaldo en tu base de datos de Supabase.
                                                        {restoreModal.summary.expenses === null && ' Como esta copia no incluye gastos, se conservarán los gastos actuales.'}
                                                    </span>
                                                </div>

                                                <div className="flex items-center justify-end gap-2.5 pt-1">
                                                    <button
                                                        onClick={() => setRestoreModal(null)}
                                                        className="px-4 py-2.5 rounded-xl text-sm font-semibold text-slate-600 hover:bg-slate-100 transition-colors"
                                                    >
                                                        Cancelar
                                                    </button>
                                                    <button
                                                        onClick={handleConfirmRestore}
                                                        className="px-5 py-2.5 rounded-xl text-sm font-bold text-white bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 shadow-lg shadow-indigo-500/25 transition-all flex items-center gap-2"
                                                    >
                                                        <Upload size={16} />
                                                        Sí, Restaurar Copia
                                                    </button>
                                                </div>
                                            </div>
                                        </>
                                    )}

                                    {restoreModal.stage === 'progress' && (
                                        <div className="p-7 space-y-5">
                                            <div className="flex flex-col items-center text-center">
                                                <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-indigo-500 to-violet-600 flex items-center justify-center text-white shadow-xl shadow-indigo-500/30 mb-4">
                                                    <Loader2 size={30} className="animate-spin" />
                                                </div>
                                                <h3 className="text-xl font-extrabold text-slate-900">
                                                    Restaurando Copia de Seguridad
                                                </h3>
                                                <p className="text-xs text-slate-500 mt-1 break-all max-w-sm">
                                                    {restoreModal.fileName}
                                                </p>
                                            </div>

                                            <div className="space-y-2">
                                                <div className="flex justify-between items-center text-xs font-semibold">
                                                    <span className="text-indigo-700">{restoreModal.statusText}</span>
                                                    <span className="text-slate-700 tabular-nums">{restoreModal.progress}%</span>
                                                </div>
                                                <div className="w-full h-3 bg-slate-100 rounded-full overflow-hidden border border-slate-200/70">
                                                    <motion.div
                                                        initial={{ width: '10%' }}
                                                        animate={{ width: `${restoreModal.progress}%` }}
                                                        transition={{ duration: 0.45, ease: 'easeOut' }}
                                                        className="h-full rounded-full bg-gradient-to-r from-indigo-500 via-violet-500 to-emerald-500"
                                                    />
                                                </div>
                                                <p className="text-[11px] text-slate-400 text-center pt-1">
                                                    No cierres esta ventana hasta que termine el proceso.
                                                </p>
                                            </div>
                                        </div>
                                    )}

                                    {restoreModal.stage === 'success' && (
                                        <div className="p-7 text-center space-y-5">
                                            <div className="mx-auto w-16 h-16 rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 flex items-center justify-center text-white shadow-xl shadow-emerald-500/30">
                                                <CheckCircle size={32} />
                                            </div>

                                            <div>
                                                <h3 className="text-2xl font-black text-slate-900 tracking-tight">
                                                    ¡Copia Restaurada!
                                                </h3>
                                                <p className="text-sm text-slate-500 mt-1.5">
                                                    Tus datos se recuperaron correctamente desde <span className="font-semibold text-slate-700">{restoreModal.fileName}</span>.
                                                </p>
                                            </div>

                                            <div className="w-full h-2 bg-emerald-100 rounded-full overflow-hidden">
                                                <div className="w-full h-full bg-gradient-to-r from-emerald-500 to-teal-500 rounded-full" />
                                            </div>

                                            <div className="grid grid-cols-3 gap-2 text-left">
                                                {[
                                                    { label: 'Socios', value: restoreModal.summary.members },
                                                    { label: 'Préstamos', value: restoreModal.summary.loans },
                                                    { label: 'Pagos', value: restoreModal.summary.weeklyPayments + restoreModal.summary.monthlyFees },
                                                ].map(item => (
                                                    <div key={item.label} className="bg-emerald-50/70 border border-emerald-200/60 rounded-xl px-3 py-2 text-center">
                                                        <p className="text-[11px] font-medium text-emerald-700">{item.label}</p>
                                                        <p className="text-sm font-extrabold text-emerald-900 tabular-nums">{item.value}</p>
                                                    </div>
                                                ))}
                                            </div>

                                            <button
                                                onClick={() => window.location.reload()}
                                                className="w-full py-3 px-5 rounded-2xl text-sm font-bold text-white bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 shadow-lg shadow-emerald-500/25 transition-all"
                                            >
                                                Continuar y Actualizar Aplicación
                                            </button>
                                        </div>
                                    )}

                                    {restoreModal.stage === 'error' && (
                                        <div className="p-7 text-center space-y-5">
                                            <div className="mx-auto w-14 h-14 rounded-2xl bg-gradient-to-br from-rose-500 to-red-600 flex items-center justify-center text-white shadow-lg shadow-rose-500/30">
                                                <AlertCircle size={28} />
                                            </div>
                                            <div>
                                                <h3 className="text-xl font-extrabold text-slate-900">
                                                    {restoreModal.title}
                                                </h3>
                                                <p className="text-sm text-slate-600 mt-2 leading-relaxed">
                                                    {restoreModal.message}
                                                </p>
                                            </div>
                                            <button
                                                onClick={() => setRestoreModal(null)}
                                                className="w-full py-2.5 px-5 rounded-2xl text-sm font-bold text-white bg-slate-900 hover:bg-slate-800 transition-colors"
                                            >
                                                Entendido
                                            </button>
                                        </div>
                                    )}
                                </div>
                            </motion.div>
                        </>
                    )}
                </AnimatePresence>

                <main className="flex-1 overflow-auto px-4 md:px-6 pb-6">
                    {children}
                </main>
            </motion.div>
        </div>
    );
};

export default Layout;
