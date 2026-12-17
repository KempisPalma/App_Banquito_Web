import React, { useState, useEffect } from 'react';
import { useBanquito } from '../context/BanquitoContext';
import { Plus, DollarSign, TrendingUp, Clock, Edit2, Trash2, AlertTriangle } from 'lucide-react';
import Modal from '../components/Modal';
import { Card } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { motion } from 'framer-motion';

const getTodayString = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const toLocalInputDate = (d: Date) => {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const Loans: React.FC = () => {
    const { loans, members, addLoan, updateLoan, deleteLoan, addLoanPayment, updateLoanPayment, deleteLoanPayment, currentUser } = useBanquito();
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [isEditMode, setIsEditMode] = useState(false);
    const [editingLoanId, setEditingLoanId] = useState<string | null>(null);
    const [paymentModalOpen, setPaymentModalOpen] = useState(false);
    const [isEditingPayment, setIsEditingPayment] = useState(false);
    const [editingPaymentId, setEditingPaymentId] = useState<string | null>(null);
    const [editingPaymentType, setEditingPaymentType] = useState<'principal' | 'interest' | null>(null);
    const [selectedLoanId, setSelectedLoanId] = useState<string | null>(null);
    const [historyModalOpen, setHistoryModalOpen] = useState(false);
    const [selectedLoanHistoryId, setSelectedLoanHistoryId] = useState<string | null>(null);
    const [historyFilter, setHistoryFilter] = useState<'all' | 'payments'>('all');
    const selectedLoanHistory = selectedLoanHistoryId ? loans.find(l => l.id === selectedLoanHistoryId) || null : null;

    const initialFormState = {
        borrowerType: 'member' as 'member' | 'external',
        memberId: '',
        actionAlias: '',
        clientName: '',
        amount: 0,
        interestRate: 10,
        startDate: getTodayString(),
        endDate: ''
    };

    const [formData, setFormData] = useState(initialFormState);

    const [paymentPrincipalAmount, setPaymentPrincipalAmount] = useState(0);
    const [paymentInterestAmount, setPaymentInterestAmount] = useState(0);
    const [paymentDate, setPaymentDate] = useState(getTodayString());
    const [loanFilter, setLoanFilter] = useState<'all' | 'pending' | 'paid' | 'due-soon'>('all');
    const [socioViewMode, setSocioViewMode] = useState<'my-loans' | 'all-loans'>('my-loans'); // For socio users
    const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
    const [paymentToDelete, setPaymentToDelete] = useState<{
        loanId: string;
        paymentId: string;
        amount: number;
        paymentType?: 'principal' | 'interest';
        dateLabel?: string;
    } | null>(null);
    const [deleteLoanConfirmOpen, setDeleteLoanConfirmOpen] = useState(false);
    const [loanToDelete, setLoanToDelete] = useState<{ loanId: string; borrowerName: string; amount: number } | null>(null);



    // Auto-set interest based on borrower type
    useEffect(() => {
        if (formData.borrowerType === 'member') {
            setFormData(prev => ({ ...prev, interestRate: 10 }));
        } else {
            setFormData(prev => ({ ...prev, interestRate: 15 })); // Default for external
        }
    }, [formData.borrowerType]);

    // Reset action alias when member changes
    useEffect(() => {
        if (formData.borrowerType === 'member' && formData.memberId) {
            const member = members.find(m => m.id === formData.memberId);
            // If member has aliases but none selected (or invalid), select the first one by default if only 1 exists
            if (member?.aliases && member.aliases.length === 1) {
                setFormData(prev => ({ ...prev, actionAlias: member.aliases![0] }));
            } else if (!member?.aliases || member.aliases.length === 0) {
                setFormData(prev => ({ ...prev, actionAlias: '' }));
            }
            // If multiple aliases, we leave it empty or keep existing if valid, user must select
        } else {
            setFormData(prev => ({ ...prev, actionAlias: '' }));
        }
    }, [formData.memberId, formData.borrowerType, members]);

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();

        // Helper to convert input date (YYYY-MM-DD) to ISO string at Local Midnight
        // This prevents the "UTC Midnight = Previous Day Local" issue
        const toIsoDate = (dateStr: string) => {
            if (!dateStr) return '';
            // Append local midnight time so Date(...) constructs it in local time
            // Then toISOString() converts to UTC correctly
            return new Date(dateStr + 'T00:00:00').toISOString();
        };

        const startDateIso = toIsoDate(formData.startDate);
        const endDateIso = toIsoDate(formData.endDate);

        if (isEditMode && editingLoanId) {
            // Update existing loan and recalculate status in case amount/interest/dates changed
            const existingLoan = loans.find(l => l.id === editingLoanId);
            const updatedFields = {
                borrowerType: formData.borrowerType,
                memberId: formData.borrowerType === 'member' ? formData.memberId : undefined,
                actionAlias: formData.borrowerType === 'member' ? formData.actionAlias : undefined,
                clientName: formData.borrowerType === 'external' ? formData.clientName : undefined,
                amount: Number(formData.amount),
                interestRate: Number(formData.interestRate),
                startDate: startDateIso,
                endDate: endDateIso
            };
            const recalculatedStatus = existingLoan
                ? (calculateTotalDue({ ...existingLoan, ...updatedFields }).remaining <= 0.01 ? 'paid' : 'active')
                : 'active';

            updateLoan(editingLoanId, {
                ...updatedFields,
                status: recalculatedStatus
            });
        } else {
            // Create new loan
            const pendingInterest = Number(formData.amount) * (Number(formData.interestRate) / 100);
            addLoan({
                borrowerType: formData.borrowerType,
                memberId: formData.borrowerType === 'member' ? formData.memberId : undefined,
                actionAlias: formData.borrowerType === 'member' ? formData.actionAlias : undefined,
                clientName: formData.borrowerType === 'external' ? formData.clientName : undefined,
                amount: Number(formData.amount),
                interestRate: Number(formData.interestRate),
                startDate: startDateIso,
                endDate: endDateIso,
                status: 'active',
                payments: [],
                pendingPrincipal: formData.amount,
                pendingInterest: pendingInterest
            });
        }
        setIsModalOpen(false);
        resetForm();
    };

    const resetForm = () => {
        setFormData(initialFormState);
        setIsEditMode(false);
        setEditingLoanId(null);
    };

    const openEditModal = (loan: typeof loans[0]) => {
        // Helper to safely format any date string to YYYY-MM-DD for input
        const toInputDate = (dateStr: string) => {
            if (!dateStr) return '';
            // If already YYYY-MM-DD, return as is
            if (/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return dateStr;

            // Otherwise parse as date and return local YYYY-MM-DD
            const d = new Date(dateStr);
            if (isNaN(d.getTime())) return '';

            return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        };

        // La fecha de vencimiento siempre es la original del préstamo.
        // No se modifica aunque haya abonos al capital.
        const currentDueDateStr = toInputDate(loan.endDate);

        setFormData({
            borrowerType: loan.borrowerType,
            memberId: loan.memberId || '',
            actionAlias: loan.actionAlias || '',
            clientName: loan.clientName || '',
            amount: loan.amount,
            interestRate: loan.interestRate,
            startDate: toInputDate(loan.startDate),
            endDate: currentDueDateStr
        });
        setEditingLoanId(loan.id);
        setIsEditMode(true);
        setIsModalOpen(true);
    };

    const handlePaymentSubmit = (e: React.FormEvent) => {
        e.preventDefault();

        // Validate that at least one amount is entered
        if (!selectedLoanId || (paymentPrincipalAmount <= 0 && paymentInterestAmount <= 0)) {
            return;
        }

        // Create date object
        // If the selected date is today, use the current time
        // If it's a past/future date, use midnight (local)
        let dateToSave: string;
        const todayStr = getTodayString();

        if (paymentDate === todayStr) {
            dateToSave = new Date().toISOString();
        } else {
            dateToSave = new Date(paymentDate + 'T00:00:00').toISOString();
        }

        if (isEditingPayment && editingPaymentId && editingPaymentType) {
            const editedAmount = editingPaymentType === 'principal' ? paymentPrincipalAmount : paymentInterestAmount;
            if (editedAmount > 0) {
                updateLoanPayment(selectedLoanId, editingPaymentId, editedAmount, editingPaymentType, dateToSave);
            }
        } else {
            // Register principal payment if amount > 0
            if (paymentPrincipalAmount > 0) {
                addLoanPayment(selectedLoanId, paymentPrincipalAmount, 'principal', dateToSave);
            }

            // Register interest payment if amount > 0
            if (paymentInterestAmount > 0) {
                addLoanPayment(selectedLoanId, paymentInterestAmount, 'interest', dateToSave);
            }
        }

        setPaymentModalOpen(false);
        setPaymentPrincipalAmount(0);
        setPaymentInterestAmount(0);
        setPaymentDate(getTodayString());
        setIsEditingPayment(false);
        setEditingPaymentId(null);
        setEditingPaymentType(null);
        setSelectedLoanId(null);
    };

    const openPaymentModal = (loanId: string) => {
        setIsEditingPayment(false);
        setEditingPaymentId(null);
        setEditingPaymentType(null);
        setPaymentPrincipalAmount(0);
        setPaymentInterestAmount(0);
        setSelectedLoanId(loanId);
        setPaymentDate(getTodayString());
        setPaymentModalOpen(true);
    };

    const closePaymentModal = () => {
        setPaymentModalOpen(false);
        setPaymentPrincipalAmount(0);
        setPaymentInterestAmount(0);
        setPaymentDate(getTodayString());
        setIsEditingPayment(false);
        setEditingPaymentId(null);
        setEditingPaymentType(null);
        setSelectedLoanId(null);
    };

    /*
    const openEditPaymentModal = (loanId: string, payment: typeof loans[0]['payments'][0]) => {
        setSelectedLoanId(loanId);
        setEditingPaymentId(payment.id);
        setPaymentDate(payment.date.split('T')[0]);
    
        if (payment.paymentType === 'principal') {
            setPaymentPrincipalAmount(payment.amount);
            setPaymentInterestAmount(0);
        } else {
            setPaymentInterestAmount(payment.amount);
            setPaymentPrincipalAmount(0);
        }
    
        setIsEditingPayment(true);
        setPaymentModalOpen(true);
    };
    */

    const confirmDeletePayment = () => {
        if (paymentToDelete) {
            deleteLoanPayment(paymentToDelete.loanId, paymentToDelete.paymentId);
            setDeleteConfirmOpen(false);
            setPaymentToDelete(null);
        }
    };

    const handleDeleteLoan = (loanId: string, borrowerName: string, amount: number) => {
        setLoanToDelete({ loanId, borrowerName, amount });
        setDeleteLoanConfirmOpen(true);
    };

    const confirmDeleteLoan = () => {
        if (loanToDelete) {
            deleteLoan(loanToDelete.loanId);
            setDeleteLoanConfirmOpen(false);
            setLoanToDelete(null);
        }
    };

    const openHistoryModal = (loan: typeof loans[0]) => {
        setSelectedLoanHistoryId(loan.id);
        setHistoryFilter('all');
        setHistoryModalOpen(true);
    };





    // Calculate interest for loans.
    // REGLA: La fecha de vencimiento (endDate) SIEMPRE se mantiene fija, sin importar
    // si hay abonos al capital antes o después de esa fecha.
    // El interés base se calcula sobre el CAPITAL PENDIENTE (no el monto original),
    // para que si se abona capital antes del vencimiento, el interés del periodo
    // se calcule sobre lo que realmente queda por pagar.
    const calculateTotalDue = (loan: typeof loans[0]) => {
        const totalPaid = loan.payments.reduce((acc, curr) => acc + curr.amount, 0);
        const now = new Date();
        // Parse date carefully to local time to avoid UTC shifting, and set to end of day (23:59:59)
        const [year, month, day] = loan.endDate.split('T')[0].split('-');
        const endDate = new Date(Number(year), Number(month) - 1, Number(day), 23, 59, 59, 999);

        // Interés base: SIEMPRE sobre el monto ORIGINAL prestado (no el pendiente).
        // Este interés se fija al momento del préstamo y no cambia.
        // Los abonos de capital reducen la mora, no el interés base.
        const baseInterest = loan.amount * (loan.interestRate / 100);

        if (now <= endDate) {
            return {
                principal: loan.amount,
                baseInterest,
                overdueInterest: 0,
                totalInterest: baseInterest,
                totalDue: loan.amount + baseInterest,
                totalPaid,
                remaining: Math.max(0, loan.amount + baseInterest - totalPaid),
                monthsOverdue: 0,
                breakdown: []
            };
        }

        // El préstamo está vencido: calcular intereses de mora mes a mes
        // basándose en el capital pendiente en cada corte mensual.
        // La fecha base SIEMPRE es el endDate original (nunca se mueve por abonos).
        let overdueInterest = 0;
        let breakdown = [];
        let currentDate = new Date(endDate);

        while (currentDate < now) {
            // Capital pagado HASTA esta fecha de corte
            const paymentsUntilCutoff = loan.payments.filter(p =>
                p.paymentType === 'principal' && new Date(p.date) <= currentDate
            );
            const principalPaidAtCutoff = paymentsUntilCutoff.reduce((acc, p) => acc + p.amount, 0);
            const remainingPrincipalAtCutoff = Math.max(0, loan.amount - principalPaidAtCutoff);

            // Si el capital ya está totalmente pagado, no genera más mora
            if (remainingPrincipalAtCutoff <= 0.01) break;

            const monthInterest = remainingPrincipalAtCutoff * (loan.interestRate / 100);
            overdueInterest += monthInterest;

            breakdown.push({
                date: new Date(currentDate),
                principal: remainingPrincipalAtCutoff,
                interest: monthInterest
            });

            // Avanzar al siguiente mes (siempre desde el endDate original)
            currentDate.setMonth(currentDate.getMonth() + 1);
        }

        const totalDue = loan.amount + baseInterest + overdueInterest;

        return {
            principal: loan.amount,
            baseInterest,
            overdueInterest,
            totalInterest: baseInterest + overdueInterest,
            totalDue,
            totalPaid,
            remaining: Math.max(0, totalDue - totalPaid),
            monthsOverdue: breakdown.length,
            breakdown
        };
    };

    return (
        <div className="space-y-8">
            <div className="flex justify-between items-center">
                <div>
                    <h1 className="text-3xl font-bold text-slate-900">Préstamos</h1>
                    <p className="text-slate-500 mt-1">Gestiona préstamos, intereses y plazos.</p>
                </div>

                {/* Socio Toggle or New Loan Button */}
                {currentUser?.role === 'socio' ? (
                    <div className="flex items-center gap-3">
                        <span className="text-sm font-semibold text-slate-700">Vista:</span>
                        <div className="relative inline-flex bg-slate-100 p-1.5 rounded-xl shadow-inner">
                            {/* Sliding background indicator */}
                            <div
                                className={`absolute top-1.5 bottom-1.5 w-[calc(50%-6px)] bg-white rounded-lg shadow-[0_2px_8px_rgba(0,0,0,0.08)] border border-slate-100/50 transition-all duration-500 cubic-bezier(0.34, 1.56, 0.64, 1) ${socioViewMode === 'my-loans'
                                    ? 'left-1.5'
                                    : 'left-[calc(50%+0px)]'
                                    }`}
                            />
                            <button
                                onClick={() => setSocioViewMode('my-loans')}
                                className={`relative z-10 w-44 py-2.5 rounded-lg text-sm font-bold transition-colors duration-300 text-center flex items-center justify-center gap-2 ${socioViewMode === 'my-loans'
                                    ? 'text-indigo-600'
                                    : 'text-slate-500 hover:text-slate-700'
                                    }`}
                            >
                                Mis Préstamos
                            </button>
                            <button
                                onClick={() => setSocioViewMode('all-loans')}
                                className={`relative z-10 w-44 py-2.5 rounded-lg text-sm font-bold transition-colors duration-300 text-center flex items-center justify-center gap-2 ${socioViewMode === 'all-loans'
                                    ? 'text-indigo-600'
                                    : 'text-slate-500 hover:text-slate-700'
                                    }`}
                            >
                                Todos los Préstamos
                            </button>
                        </div>
                    </div>
                ) : (
                    <Button onClick={() => setIsModalOpen(true)} className="shadow-lg shadow-orange-500/20 bg-orange-600 hover:bg-orange-700 focus:ring-orange-500">
                        <Plus size={20} className="mr-2" />
                        Nuevo Préstamo
                    </Button>
                )}
            </div>

            {/* Filter Buttons */}
            <div className="flex gap-2 flex-wrap">
                <button
                    onClick={() => setLoanFilter('all')}
                    className={`px-4 py-2 rounded-lg text-sm font-medium transition-all ${loanFilter === 'all'
                        ? 'bg-slate-900 text-white shadow-md'
                        : 'bg-white text-slate-600 border border-slate-200 hover:border-slate-300'
                        }`}
                >
                    Todos ({loans.length})
                </button>
                <button
                    onClick={() => setLoanFilter('pending')}
                    className={`px-4 py-2 rounded-lg text-sm font-medium transition-all ${loanFilter === 'pending'
                        ? 'bg-orange-600 text-white shadow-md'
                        : 'bg-white text-slate-600 border border-slate-200 hover:border-slate-300'
                        }`}
                >
                    Pendientes ({loans.filter(l => l.status !== 'paid').length})
                </button>
                <button
                    onClick={() => setLoanFilter('paid')}
                    className={`px-4 py-2 rounded-lg text-sm font-medium transition-all ${loanFilter === 'paid'
                        ? 'bg-emerald-600 text-white shadow-md'
                        : 'bg-white text-slate-600 border border-slate-200 hover:border-slate-300'
                        }`}
                >
                    Pagados ({loans.filter(l => l.status === 'paid').length})
                </button>
                <button
                    onClick={() => setLoanFilter('due-soon')}
                    className={`px-4 py-2 rounded-lg text-sm font-medium transition-all ${loanFilter === 'due-soon'
                        ? 'bg-red-600 text-white shadow-md'
                        : 'bg-white text-slate-600 border border-slate-200 hover:border-slate-300'
                        }`}
                >
                    Próximos a Vencer ({loans.filter(l => {
                        const daysUntilDue = Math.ceil((new Date(l.endDate).getTime() - new Date().getTime()) / (1000 * 60 * 60 * 24));
                        return daysUntilDue > 0 && daysUntilDue <= 7 && l.status !== 'paid';
                    }).length})
                </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
                {loans.filter(loan => {
                    // Filter by loan status
                    if (loanFilter === 'all') return true;
                    if (loanFilter === 'paid') return loan.status === 'paid';
                    if (loanFilter === 'pending') return loan.status !== 'paid';
                    if (loanFilter === 'due-soon') {
                        const daysUntilDue = Math.ceil((new Date(loan.endDate).getTime() - new Date().getTime()) / (1000 * 60 * 60 * 24));
                        return daysUntilDue > 0 && daysUntilDue <= 7 && loan.status !== 'paid';
                    }
                    return true;
                }).filter(loan => {
                    // Filter by member if user is 'socio'
                    if (currentUser?.role === 'socio') {
                        // If viewing "my loans", only show loans for this member
                        if (socioViewMode === 'my-loans') {
                            // Find the member associated with this loan
                            const borrower = members.find(m => m.id === loan.memberId);
                            // Compare the member's cedula with the current user's username (which is the cedula)
                            // Relaxed comparison to handle string/number differences
                            return loan.borrowerType === 'member' && borrower && String(borrower.cedula) === String(currentUser.username);
                        }
                        // If viewing "all loans", show all loans (no filter)
                        return true;
                    }
                    return true;
                }).sort((a, b) => new Date(b.startDate).getTime() - new Date(a.startDate).getTime())
                    .map((loan, index) => {
                        const member = loan.borrowerType === 'member' ? members.find(m => m.id === loan.memberId) : null;
                        const borrowerName = loan.borrowerType === 'member' ? (member?.name || 'Socio Desconocido') : loan.clientName;

                        const originalDueDate = new Date(loan.endDate);
                        const isOverdue = new Date() > originalDueDate && loan.status !== 'paid';
                        const calculations = calculateTotalDue(loan);
                        
                        // La próxima fecha de corte avanza 1 mes por cada mes de mora generado
                        const nextDueDate = new Date(loan.endDate);
                        if (calculations.monthsOverdue > 0) {
                            nextDueDate.setMonth(nextDueDate.getMonth() + calculations.monthsOverdue);
                        }
                        
                        const progress = Math.min((calculations.totalPaid / calculations.totalDue) * 100, 100);


                        return (
                            <motion.div
                                key={loan.id}
                                initial={{ opacity: 0, y: 20 }}
                                animate={{ opacity: 1, y: 0 }}
                                transition={{ delay: index * 0.1 }}
                                className=""
                            >
                                <Card className="flex flex-col border-none shadow-lg shadow-slate-200/40 hover:shadow-xl hover:shadow-slate-300/50 transition-all duration-300 overflow-hidden group rounded-2xl" padding="none">
                                    <div className="p-4 flex-1">
                                        <div className="flex justify-between items-start mb-3">
                                            <div>
                                                <div className="flex items-center space-x-1.5">
                                                    <h3 className="font-bold text-base text-slate-800">{borrowerName}</h3>
                                                </div>
                                                {loan.actionAlias && (
                                                    <p className="text-xs text-indigo-600 font-bold mt-0.5">
                                                        {loan.actionAlias}
                                                    </p>
                                                )}
                                                <div className="flex flex-col mt-1 space-y-0.5">
                                                    <p className="text-[10px] flex items-center font-medium text-slate-400">
                                                        <Clock size={10} className="mr-1" />
                                                        Inicio: {new Date(loan.startDate).toLocaleDateString()}
                                                    </p>
                                                    <p className={`text-[10px] flex items-center font-medium ${isOverdue ? 'text-red-500 font-semibold' : 'text-slate-500'}`}>
                                                        <Clock size={10} className="mr-1" />
                                                        Vence: {originalDueDate.toLocaleDateString()}
                                                    </p>
                                                    {calculations.monthsOverdue > 0 && (
                                                        <p className="text-[10px] flex items-center font-semibold text-red-600">
                                                            <AlertTriangle size={10} className="mr-1" />
                                                            Corte mora: {nextDueDate.toLocaleDateString()}
                                                        </p>
                                                    )}
                                                </div>
                                            </div>
                                            <span className={`px-2 py-1 rounded text-[10px] font-bold uppercase tracking-wider ${Math.abs(calculations.totalPaid - calculations.totalDue) < 0.1 || calculations.totalPaid >= calculations.totalDue
                                                ? 'bg-emerald-100 text-emerald-700'
                                                : 'bg-orange-100 text-orange-700'
                                                }`}>
                                                {Math.abs(calculations.totalPaid - calculations.totalDue) < 0.1 || calculations.totalPaid >= calculations.totalDue ? 'PAGADO' : 'ACTIVO'}
                                            </span>
                                        </div>

                                        <div className="space-y-2 mb-3">
                                            <div className="flex justify-between text-xs items-center p-2 rounded-lg bg-slate-50">
                                                <span className="text-slate-500 font-medium">Monto Prestado</span>
                                                <span className="font-bold text-slate-900 text-sm">${calculations.principal.toFixed(2)}</span>
                                            </div>

                                            <div className="flex justify-between text-xs items-center px-1.5 pt-1">
                                                <span className="text-slate-500 flex items-center font-medium">
                                                    <TrendingUp size={11} className="mr-1 text-orange-500" />
                                                    Interés Base ({loan.interestRate}%)
                                                </span>
                                                <span className="font-bold text-orange-600 text-xs py-0.5 px-1 bg-orange-50 rounded">
                                                    +${calculations.baseInterest.toFixed(2)}
                                                </span>
                                            </div>

                                            {calculations.overdueInterest > 0 && (
                                                <div className="flex justify-between text-xs items-center px-1.5">
                                                    <span className="text-red-600 flex items-center font-medium">
                                                        <AlertTriangle size={11} className="mr-1" />
                                                        Mora ({calculations.monthsOverdue} {calculations.monthsOverdue === 1 ? 'mes' : 'meses'})
                                                    </span>
                                                    <span className="font-bold text-red-700 text-xs py-0.5 px-1 bg-red-50 rounded">
                                                        +${calculations.overdueInterest.toFixed(2)}
                                                    </span>
                                                </div>
                                            )}

                                            <div className="pt-2 border-t border-slate-100">
                                                <div className="flex justify-between items-end mb-1.5">
                                                    <span className="text-xs text-slate-500 font-medium">Total a Pagar</span>
                                                    <span className="text-lg font-bold text-slate-900">${calculations.remaining.toFixed(2)}</span>
                                                </div>
                                                <div className="flex justify-between text-[10px] font-semibold text-emerald-600 bg-emerald-50 rounded-lg px-2 py-1">
                                                    <span>Capital: ${Math.max(0, calculations.principal - loan.payments.filter(p => p.paymentType === 'principal').reduce((a, p) => a + p.amount, 0)).toFixed(2)}</span>
                                                    <span>Interés: ${Math.max(0, calculations.totalInterest - loan.payments.filter(p => p.paymentType === 'interest').reduce((a, p) => a + p.amount, 0)).toFixed(2)}</span>
                                                </div>
                                            </div>
                                        </div>

                                        {/* Progress & Balances */}
                                        <div className="space-y-3 mb-2">
                                            <div className="flex justify-between text-[10px] uppercase font-bold text-slate-500">
                                                <span>Progreso</span>
                                                <div className="flex items-center gap-1">
                                                    <span className="text-slate-400 font-normal normal-case mr-1">
                                                        (${calculations.totalPaid.toFixed(2)} de ${calculations.totalDue.toFixed(2)})
                                                    </span>
                                                    <span className="text-emerald-600">{Math.round(progress)}%</span>
                                                </div>
                                            </div>
                                            <div className="w-full bg-slate-100 rounded-full h-2 overflow-hidden">
                                                <div
                                                    className="bg-emerald-500 h-full rounded-full transition-all duration-500"
                                                    style={{ width: `${progress}%` }}
                                                />
                                            </div>
                                        </div>

                                        {/* View Details Button (Replaces inline history) */}
                                        <div className="mt-3">
                                            <button
                                                onClick={() => openHistoryModal(loan)}
                                                className="w-full flex items-center justify-center gap-2 py-2 rounded-lg text-xs font-bold text-indigo-600 bg-indigo-50 hover:bg-indigo-100 transition-colors"
                                            >
                                                <DollarSign size={14} />
                                                Ver Detalles y Pagos
                                            </button>
                                        </div>

                                    </div>

                                    <div className="bg-white border-t border-slate-100 px-3 py-3 mt-auto">
                                        <div className="flex items-center justify-between gap-2">
                                            {currentUser?.role !== 'socio' ? (
                                                <>
                                                    <button
                                                        onClick={() => openEditModal(loan)}
                                                        className="p-1.5 rounded-lg text-blue-600 bg-blue-50 border border-blue-100 hover:bg-blue-500 hover:text-white hover:shadow-md transition-all duration-300 transform active:scale-95"
                                                        title="Editar préstamo"
                                                    >
                                                        <Edit2 size={16} />
                                                    </button>

                                                    <button
                                                        onClick={() => openPaymentModal(loan.id)}
                                                        disabled={calculations.remaining <= 0.01}
                                                        className="flex-1 flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl font-bold text-xs bg-gradient-to-r from-emerald-500 to-teal-500 text-white shadow-md shadow-emerald-500/20 hover:shadow-lg hover:shadow-emerald-500/30 hover:-translate-y-0.5 active:translate-y-0 transition-all duration-300 group/btn disabled:opacity-50 disabled:cursor-not-allowed disabled:shadow-none disabled:transform-none"
                                                        title={calculations.remaining <= 0.01 ? "Préstamo pagado" : "Registrar abono"}
                                                    >
                                                        <DollarSign size={16} className="group-hover/btn:rotate-12 transition-transform" />
                                                        <span>ABONAR</span>
                                                    </button>

                                                    <button
                                                        onClick={() => handleDeleteLoan(loan.id, borrowerName || '', loan.amount)}
                                                        className="p-1.5 rounded-lg text-rose-600 bg-rose-50 border border-rose-100 hover:bg-rose-500 hover:text-white hover:shadow-md transition-all duration-300 transform active:scale-95"
                                                        title="Eliminar préstamo"
                                                    >
                                                        <Trash2 size={16} />
                                                    </button>
                                                </>
                                            ) : null}
                                        </div>
                                    </div>
                                </Card>
                            </motion.div>
                        );
                    })}
            </div>

            {/* New/Edit Loan Modal */}
            <Modal
                isOpen={isModalOpen}
                onClose={() => {
                    setIsModalOpen(false);
                    resetForm();
                }}
                title={isEditMode ? "Editar Préstamo" : "Nuevo Préstamo"}
            >
                <form onSubmit={handleSubmit} className="space-y-5">
                    <div>
                        <label className="block text-sm font-medium text-slate-700 mb-1.5">Tipo de Deudor</label>
                        <div className="flex space-x-4">
                            <label className="flex items-center space-x-2 cursor-pointer">
                                <input
                                    type="radio"
                                    checked={formData.borrowerType === 'member'}
                                    onChange={() => setFormData({ ...formData, borrowerType: 'member' })}
                                    className="text-orange-600 focus:ring-orange-500"
                                />
                                <span>Socio</span>
                            </label>
                            <label className="flex items-center space-x-2 cursor-pointer">
                                <input
                                    type="radio"
                                    checked={formData.borrowerType === 'external'}
                                    onChange={() => setFormData({ ...formData, borrowerType: 'external' })}
                                    className="text-orange-600 focus:ring-orange-500"
                                />
                                <span>Externo</span>
                            </label>
                        </div>
                    </div>

                    {formData.borrowerType === 'member' ? (
                        <>
                            <div>
                                <label className="block text-sm font-medium text-slate-700 mb-1.5">Socio</label>
                                <select
                                    required
                                    value={formData.memberId}
                                    onChange={(e) => setFormData({ ...formData, memberId: e.target.value })}
                                    className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 transition-all"
                                >
                                    <option value="">Seleccionar Socio</option>
                                    {members.map(m => (
                                        <option key={m.id} value={m.id}>{m.name}</option>
                                    ))}
                                </select>
                            </div>
                            {formData.memberId && members.find(m => m.id === formData.memberId)?.aliases && (members.find(m => m.id === formData.memberId)?.aliases?.length || 0) > 1 && (
                                <div>
                                    <label className="block text-sm font-medium text-slate-700 mb-1.5">Acción / Letra</label>
                                    <select
                                        required
                                        value={formData.actionAlias}
                                        onChange={(e) => setFormData({ ...formData, actionAlias: e.target.value })}
                                        className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 transition-all"
                                    >
                                        <option value="">Seleccionar Acción</option>
                                        {members.find(m => m.id === formData.memberId)?.aliases?.map((alias, idx) => (
                                            <option key={idx} value={alias}>{alias}</option>
                                        ))}
                                    </select>
                                </div>
                            )}
                        </>
                    ) : (
                        <div>
                            <label className="block text-sm font-medium text-slate-700 mb-1.5">Nombre del Cliente</label>
                            <input
                                type="text"
                                required
                                value={formData.clientName}
                                onChange={(e) => setFormData({ ...formData, clientName: e.target.value })}
                                className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 transition-all"
                                placeholder="Ej. Cliente Externo"
                            />
                        </div>
                    )}

                    <div className="grid grid-cols-2 gap-4">
                        <div>
                            <label className="block text-sm font-medium text-slate-700 mb-1.5">Monto ($)</label>
                            <input
                                type="number"
                                required
                                min="1"
                                value={formData.amount}
                                onChange={(e) => setFormData({ ...formData, amount: e.target.valueAsNumber })}
                                className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 transition-all"
                            />
                        </div>
                        <div>
                            <label className="block text-sm font-medium text-slate-700 mb-1.5">Interés (%)</label>
                            <input
                                type="number"
                                required
                                min="0"
                                value={formData.interestRate}
                                onChange={(e) => setFormData({ ...formData, interestRate: e.target.valueAsNumber })}
                                className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 transition-all"
                            />
                        </div>
                    </div>

                    <div className="grid grid-cols-2 gap-4">
                        <div>
                            <label className="block text-sm font-medium text-slate-700 mb-1.5">Fecha Inicio</label>
                            <input
                                type="date"
                                required
                                value={formData.startDate}
                                onChange={(e) => {
                                    const newStartDate = e.target.value;
                                    setFormData(prev => {
                                        // Only auto-update end date if it's NOT edit mode (fresh loan) 
                                        // OR if you want it to always update when start date changes?
                                        // Usually safer to always update IF the user explicitly changes start date.

                                        const start = new Date(newStartDate);
                                        const end = new Date(start);
                                        end.setMonth(end.getMonth() + 1);

                                        return {
                                            ...prev,
                                            startDate: newStartDate,
                                            endDate: end.toISOString().split('T')[0]
                                        };
                                    });
                                }}
                                className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 transition-all"
                            />
                        </div>
                        <div>
                            <label className="block text-sm font-medium text-slate-700 mb-1.5">Fecha Vencimiento</label>
                            <input
                                type="date"
                                required
                                value={formData.endDate}
                                onChange={(e) => setFormData({ ...formData, endDate: e.target.value })}
                                className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 transition-all"
                            />
                        </div>
                    </div>

                    <div className="flex justify-end space-x-3 pt-4">
                        <Button type="button" variant="ghost" onClick={() => setIsModalOpen(false)}>
                            Cancelar
                        </Button>
                        <Button type="submit" className="bg-orange-600 hover:bg-orange-700">
                            {isEditMode ? 'Guardar Cambios' : 'Crear Préstamo'}
                        </Button>
                    </div>
                </form>
            </Modal>

            {/* Payment Modal */}
            <Modal
                isOpen={paymentModalOpen}
                onClose={closePaymentModal}
                title={isEditingPayment ? `Editar Abono (${editingPaymentType === 'principal' ? 'Capital' : 'Interés'})` : "Registrar Abono"}
                zIndex="z-[60]"
            >
                <form onSubmit={handlePaymentSubmit} className="space-y-5">
                    <div>
                        <label className="block text-sm font-medium text-slate-700 mb-1.5">Fecha del Abono</label>
                        <input
                            type="date"
                            value={paymentDate}
                            onChange={(e) => setPaymentDate(e.target.value)}
                            className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 transition-all"
                        />
                    </div>

                    <div className="grid grid-cols-2 gap-4">
                        <div>
                            <div className="flex justify-between mb-1.5 items-center">
                                <label className="block text-sm font-medium text-slate-700">Capital ($)</label>
                                {selectedLoanId && (() => {
                                    const loan = loans.find(l => l.id === selectedLoanId);
                                    if (!loan) return null;
                                    const paidPrincipal = loan.payments.filter(p => p.paymentType === 'principal').reduce((a, c) => a + c.amount, 0);
                                    const pendingPrincipal = Math.max(0, loan.amount - paidPrincipal);
                                    return (
                                        <span className="text-[10px] font-bold text-slate-500 bg-slate-100 px-2 py-0.5 rounded-full">
                                            Debe: ${pendingPrincipal.toFixed(2)}
                                        </span>
                                    );
                                })()}
                            </div>
                            <input
                                type="number"
                                min="0"
                                step="0.01"
                                value={paymentPrincipalAmount || ''}
                                onChange={(e) => setPaymentPrincipalAmount(e.target.value === '' ? 0 : Math.max(0, e.target.valueAsNumber))}
                                onKeyDown={(e) => {
                                    if (e.key === '-' || e.key === 'e' || e.key === 'E') {
                                        e.preventDefault();
                                    }
                                }}
                                disabled={isEditingPayment && editingPaymentType !== 'principal'}
                                placeholder="0.00"
                                className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all disabled:opacity-60 disabled:cursor-not-allowed disabled:bg-slate-100"
                            />
                            <p className="text-xs text-slate-500 mt-1">Pago al monto prestado</p>
                        </div>

                        <div>
                            <div className="flex justify-between mb-1.5 items-center">
                                <label className="block text-sm font-medium text-slate-700">Interés ($)</label>
                                {selectedLoanId && (() => {
                                    const loan = loans.find(l => l.id === selectedLoanId);
                                    if (!loan) return null;
                                    const calcs = calculateTotalDue(loan);
                                    const paidInterest = loan.payments.filter(p => p.paymentType === 'interest').reduce((a, c) => a + c.amount, 0);
                                    // Total interest due is baseInterest + overdueInterest (from calcs)
                                    const pendingInterest = Math.max(0, calcs.totalInterest - paidInterest);
                                    return (
                                        <span className="text-[10px] font-bold text-slate-500 bg-slate-100 px-2 py-0.5 rounded-full">
                                            Debe: ${pendingInterest.toFixed(2)}
                                        </span>
                                    );
                                })()}
                            </div>
                            <input
                                type="number"
                                min="0"
                                step="0.01"
                                value={paymentInterestAmount || ''}
                                onChange={(e) => setPaymentInterestAmount(e.target.value === '' ? 0 : Math.max(0, e.target.valueAsNumber))}
                                onKeyDown={(e) => {
                                    if (e.key === '-' || e.key === 'e' || e.key === 'E') {
                                        e.preventDefault();
                                    }
                                }}
                                disabled={isEditingPayment && editingPaymentType !== 'interest'}
                                placeholder="0.00"
                                className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all disabled:opacity-60 disabled:cursor-not-allowed disabled:bg-slate-100"
                            />
                            <p className="text-xs text-slate-500 mt-1">Pago a intereses</p>
                        </div>
                    </div>

                    {(paymentPrincipalAmount <= 0 && paymentInterestAmount <= 0) && (
                        <p className="text-sm text-amber-600 bg-amber-50 border border-amber-200 rounded-lg p-3">
                            Debe ingresar al menos un monto (Capital o Interés)
                        </p>
                    )}

                    <div className="flex justify-end space-x-3 pt-4">
                        <Button type="button" variant="ghost" onClick={closePaymentModal}>
                            Cancelar
                        </Button>
                        <Button
                            type="submit"
                            className="bg-emerald-600 hover:bg-emerald-700"
                            disabled={paymentPrincipalAmount <= 0 && paymentInterestAmount <= 0}
                        >
                            {isEditingPayment ? 'Guardar Cambios' : 'Registrar Pago'}
                        </Button>
                    </div>
                </form>
            </Modal>

            {/* Delete Payment Confirmation Modal */}
            <Modal
                isOpen={deleteConfirmOpen}
                onClose={() => {
                    setDeleteConfirmOpen(false);
                    setPaymentToDelete(null);
                }}
                title=""
                zIndex="z-[60]"
            >
                <div className="text-center py-4">
                    <div className="mx-auto w-16 h-16 rounded-full bg-red-100 flex items-center justify-center mb-4">
                        <AlertTriangle className="text-red-600" size={32} />
                    </div>
                    <h3 className="text-xl font-bold text-slate-900 mb-2">¿Eliminar este pago?</h3>
                    <p className="text-slate-600 mb-1">Esta acción no se puede deshacer y recalculará el saldo del préstamo.</p>
                    {paymentToDelete && (
                        <div className="mt-4 p-4 bg-slate-50 rounded-xl space-y-1">
                            {paymentToDelete.paymentType && (
                                <span className={`inline-block text-[10px] font-bold px-2 py-0.5 rounded-full uppercase ${paymentToDelete.paymentType === 'principal' ? 'bg-blue-100 text-blue-700' : 'bg-purple-100 text-purple-700'}`}>
                                    {paymentToDelete.paymentType === 'principal' ? 'Abono a Capital' : 'Abono a Interés'}
                                </span>
                            )}
                            <p className="text-2xl font-bold text-slate-900">${paymentToDelete.amount.toFixed(2)}</p>
                            {paymentToDelete.dateLabel && (
                                <p className="text-xs text-slate-500">Registrado el {paymentToDelete.dateLabel}</p>
                            )}
                        </div>
                    )}
                    <div className="flex gap-3 mt-6">
                        <Button
                            type="button"
                            variant="ghost"
                            onClick={() => {
                                setDeleteConfirmOpen(false);
                                setPaymentToDelete(null);
                            }}
                            className="flex-1"
                        >
                            Cancelar
                        </Button>
                        <Button
                            type="button"
                            onClick={confirmDeletePayment}
                            className="flex-1 bg-red-600 hover:bg-red-700"
                        >
                            Sí, Eliminar
                        </Button>
                    </div>
                </div>
            </Modal>

            {/* Delete Loan Confirmation Modal */}
            <Modal
                isOpen={deleteLoanConfirmOpen}
                onClose={() => {
                    setDeleteLoanConfirmOpen(false);
                    setLoanToDelete(null);
                }}
                title=""
            >
                <div className="text-center py-4">
                    <div className="mx-auto w-16 h-16 rounded-full bg-red-100 flex items-center justify-center mb-4">
                        <AlertTriangle className="text-red-600" size={32} />
                    </div>
                    <h3 className="text-xl font-bold text-slate-900 mb-2">¿Eliminar este préstamo?</h3>
                    <p className="text-slate-600 mb-1">Esta acción no se puede deshacer.</p>
                    {loanToDelete && (
                        <div className="mt-4 p-4 bg-slate-50 rounded-xl">
                            <p className="text-sm text-slate-500">Préstamo de</p>
                            <p className="text-lg font-bold text-slate-900 mb-2">{loanToDelete.borrowerName}</p>
                            <p className="text-sm text-slate-500">Monto prestado</p>
                            <p className="text-2xl font-bold text-slate-900">${loanToDelete.amount.toFixed(2)}</p>
                        </div>
                    )}
                    <div className="flex gap-3 mt-6">
                        <Button
                            type="button"
                            variant="ghost"
                            onClick={() => {
                                setDeleteLoanConfirmOpen(false);
                                setLoanToDelete(null);
                            }}
                            className="flex-1"
                        >
                            Cancelar
                        </Button>
                        <Button
                            type="button"
                            onClick={confirmDeleteLoan}
                            className="flex-1 bg-red-600 hover:bg-red-700"
                        >
                            Sí, Eliminar
                        </Button>
                    </div>
                </div>
            </Modal>


            {/* History Modal */}
            <Modal
                isOpen={historyModalOpen}
                onClose={() => {
                    setHistoryModalOpen(false);
                    setSelectedLoanHistoryId(null);
                }}
                title="Historial de Pagos"
                maxWidth="max-w-2xl"
            >
                {selectedLoanHistory && (() => {
                    const member = selectedLoanHistory.borrowerType === 'member' ? members.find(m => m.id === selectedLoanHistory.memberId) : null;
                    const borrowerName = selectedLoanHistory.borrowerType === 'member' ? (member?.name || 'Socio Desconocido') : selectedLoanHistory.clientName;

                    const originalDueDate = new Date(selectedLoanHistory.endDate);
                    const isOverdue = new Date() > originalDueDate && selectedLoanHistory.status !== 'paid';
                    const calculations = calculateTotalDue(selectedLoanHistory);

                    const totalPrincipalPaid = selectedLoanHistory.payments
                        .filter(p => p.paymentType === 'principal')
                        .reduce((a, p) => a + p.amount, 0);
                    const totalInterestPaid = selectedLoanHistory.payments
                        .filter(p => p.paymentType === 'interest')
                        .reduce((a, p) => a + p.amount, 0);

                    // La próxima fecha de corte avanza 1 mes por cada mes de mora generado
                    const nextDueDate = new Date(selectedLoanHistory.endDate);
                    if (calculations.monthsOverdue > 0) {
                        nextDueDate.setMonth(nextDueDate.getMonth() + calculations.monthsOverdue);
                    }

                    return (
                        <div className="space-y-6">
                            {/* Loan Header Card with Summary */}
                            <div className="bg-slate-50 p-5 rounded-2xl border border-slate-100 shadow-sm relative overflow-hidden">
                                {/* Decorative background elements */}
                                <div className="absolute top-0 right-0 p-4 opacity-5">
                                    <DollarSign size={100} className="text-indigo-900" />
                                </div>

                                <div className="relative z-10">
                                    <div className="flex justify-between items-start mb-4">
                                        <div>
                                            <h3 className="font-bold text-slate-800 text-xl leading-tight">{borrowerName}</h3>
                                            {selectedLoanHistory.actionAlias && (
                                                <p className="text-sm font-bold text-indigo-600 mt-0.5">{selectedLoanHistory.actionAlias}</p>
                                            )}
                                        </div>
                                        <div className="flex items-center gap-2">
                                            {currentUser?.role !== 'socio' && calculations.remaining > 0.01 && (
                                                <button
                                                    type="button"
                                                    onClick={() => openPaymentModal(selectedLoanHistory.id)}
                                                    className="px-3 py-1 rounded-lg text-xs font-bold bg-emerald-600 text-white hover:bg-emerald-700 transition-colors shadow-sm"
                                                >
                                                    + Abonar
                                                </button>
                                            )}
                                            <span className={`px-2.5 py-1 rounded-lg text-xs font-bold uppercase tracking-wide border shadow-sm ${calculations.remaining <= 0.01 ? 'bg-emerald-50 text-emerald-700 border-emerald-100' :
                                                isOverdue ? 'bg-red-50 text-red-700 border-red-100' :
                                                    'bg-blue-50 text-blue-700 border-blue-100'
                                                }`}>
                                                {calculations.remaining <= 0.01 ? 'Pagado' : isOverdue ? 'Vencido' : 'Activo'}
                                            </span>
                                        </div>
                                    </div>

                                    <div className="grid grid-cols-2 gap-4 mb-4">
                                        <div className="bg-white p-3 rounded-xl border border-slate-100 shadow-sm">
                                            <p className="text-[10px] text-slate-400 uppercase font-bold tracking-wider mb-1">Monto Original</p>
                                            <p className="text-lg font-black text-slate-900">${selectedLoanHistory.amount.toFixed(2)}</p>
                                        </div>
                                        <div className="bg-white p-3 rounded-xl border border-slate-100 shadow-sm">
                                            <p className="text-[10px] text-slate-400 uppercase font-bold tracking-wider mb-1">Total a Pagar</p>
                                            <p className="text-lg font-black text-slate-900 mb-2">${calculations.remaining.toFixed(2)}</p>
                                            <div className="flex justify-between text-[10px] font-semibold text-emerald-600 bg-emerald-50 rounded-lg px-2 py-1">
                                                <span>Capital: ${Math.max(0, calculations.principal - totalPrincipalPaid).toFixed(2)}</span>
                                                <span>Interés: ${Math.max(0, calculations.totalInterest - totalInterestPaid).toFixed(2)}</span>
                                            </div>
                                        </div>
                                    </div>

                                    {/* Dates */}
                                    <div className="flex flex-wrap gap-3 text-xs text-slate-500 font-medium bg-white/70 p-2.5 rounded-lg">
                                        <div className="flex items-center gap-1.5">
                                            <Clock size={12} className="text-slate-400" />
                                            <span>Inicio: {new Date(selectedLoanHistory.startDate).toLocaleDateString()}</span>
                                        </div>
                                        <div className="w-px h-4 bg-slate-300 hidden sm:block"></div>
                                        <div className="flex items-center gap-1.5">
                                            <Clock size={12} className={isOverdue ? "text-red-500" : "text-slate-400"} />
                                            <span className={isOverdue ? "text-red-600 font-bold" : ""}>
                                                Vence: {originalDueDate.toLocaleDateString()}
                                            </span>
                                        </div>
                                        {calculations.monthsOverdue > 0 && (
                                            <>
                                                <div className="w-px h-4 bg-slate-300 hidden sm:block"></div>
                                                <div className="flex items-center gap-1.5 text-red-600 font-bold">
                                                    <AlertTriangle size={12} />
                                                    <span>
                                                        Próx. corte mora ({calculations.monthsOverdue} {calculations.monthsOverdue === 1 ? 'mes' : 'meses'}): {nextDueDate.toLocaleDateString()}
                                                    </span>
                                                </div>
                                            </>
                                        )}
                                    </div>

                                    {/* Progress Bar */}
                                    <div className="mt-4 pt-4 border-t border-slate-200/60">
                                        <div className="flex justify-between items-end mb-2">
                                            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Progreso</span>
                                            <div className="text-xs font-medium">
                                                <span className="text-slate-400 mr-1">
                                                    (${calculations.totalPaid.toFixed(2)} de ${calculations.totalDue.toFixed(2)})
                                                </span>
                                                <span className="text-emerald-600 font-bold">
                                                    {Math.round((calculations.totalPaid / calculations.totalDue) * 100)}%
                                                </span>
                                            </div>
                                        </div>
                                        <div className="h-2 bg-slate-200/50 rounded-full overflow-hidden">
                                            <div
                                                className="h-full bg-emerald-500 rounded-full transition-all duration-500"
                                                style={{ width: `${Math.min(100, Math.max(0, (calculations.totalPaid / calculations.totalDue) * 100))}%` }}
                                            />
                                        </div>
                                    </div>
                                </div>
                            </div>

                            {/* Breakdown Section */}
                            <div>
                                <h4 className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-3 px-1 flex items-center gap-2">
                                    <TrendingUp size={14} />
                                    Detalle Financiero
                                </h4>
                                <div className="bg-white border border-slate-100 rounded-xl overflow-hidden divide-y divide-slate-50">
                                    {/* Base Interest */}
                                    <div className="p-3 flex justify-between items-center hover:bg-slate-50 transition-colors">
                                        <div className="flex items-center gap-3">
                                            <div className="w-8 h-8 rounded-full bg-orange-50 text-orange-600 flex items-center justify-center">
                                                <TrendingUp size={14} />
                                            </div>
                                            <div>
                                                <p className="text-sm font-bold text-slate-700">Interés Base</p>
                                                <p className="text-[10px] text-slate-400">Tasa fija del {selectedLoanHistory.interestRate}% sobre ${selectedLoanHistory.amount.toFixed(2)}</p>
                                            </div>
                                        </div>
                                        <div className="text-right">
                                            <p className="font-bold text-slate-900">+${calculations.baseInterest.toFixed(2)}</p>
                                            <p className="text-[10px] text-slate-500 font-medium mt-0.5">Capital + interés base: ${(selectedLoanHistory.amount + calculations.baseInterest).toFixed(2)}</p>
                                        </div>
                                    </div>

                                    {/* Overdue Interest Rows */}
                                    {calculations.breakdown.length > 0 ? (
                                        calculations.breakdown.map((item, idx) => (
                                            <div key={idx} className="p-3 flex justify-between items-center hover:bg-red-50/50 transition-colors bg-red-50/10">
                                                <div className="flex items-center gap-3">
                                                    <div className="w-8 h-8 rounded-full bg-red-100 text-red-600 flex items-center justify-center border border-red-200">
                                                        <AlertTriangle size={14} />
                                                    </div>
                                                    <div>
                                                        <p className="text-sm font-bold text-red-700">Mora Mes {idx + 1}</p>
                                                        <p className="text-[10px] text-red-500">
                                                            Corte el {new Date(item.date).toLocaleDateString()}
                                                        </p>
                                                    </div>
                                                </div>
                                                <div className="text-right">
                                                    <p className="font-bold text-red-700">+${item.interest.toFixed(2)}</p>
                                                    <p className="text-[10px] text-red-500">sobre ${item.principal.toFixed(2)} de capital pendiente</p>
                                                    <p className="text-[10px] text-slate-500 font-medium mt-0.5">Subtotal corte: ${(item.principal + item.interest).toFixed(2)}</p>
                                                </div>
                                            </div>
                                        ))
                                    ) : null}

                                    {/* Total Footer */}
                                    <div className="p-3 bg-slate-50 flex justify-between items-center">
                                        <p className="text-xs font-bold text-slate-500 uppercase">Total Intereses Generados</p>
                                        <p className="text-sm font-black text-slate-800">${(calculations.baseInterest + calculations.overdueInterest).toFixed(2)}</p>
                                    </div>
                                </div>
                            </div>

                            {/* Payments Summary Strip */}
                            <div className="grid grid-cols-3 gap-2">
                                <div className="bg-blue-50/70 border border-blue-100 rounded-xl p-2.5 text-center">
                                    <p className="text-[10px] font-bold text-blue-600 uppercase">Capital Pagado</p>
                                    <p className="text-sm font-black text-blue-900">${totalPrincipalPaid.toFixed(2)}</p>
                                </div>
                                <div className="bg-purple-50/70 border border-purple-100 rounded-xl p-2.5 text-center">
                                    <p className="text-[10px] font-bold text-purple-600 uppercase">Interés Pagado</p>
                                    <p className="text-sm font-black text-purple-900">${totalInterestPaid.toFixed(2)}</p>
                                </div>
                                <div className="bg-emerald-50/70 border border-emerald-100 rounded-xl p-2.5 text-center">
                                    <p className="text-[10px] font-bold text-emerald-600 uppercase">Total Abonado</p>
                                    <p className="text-sm font-black text-emerald-900">${calculations.totalPaid.toFixed(2)}</p>
                                </div>
                            </div>

                            {/* Consolidated Transaction History */}
                            <div className="mt-4">
                                <div className="flex flex-wrap items-center justify-between gap-2 mb-3 px-1">
                                    <h4 className="text-xs font-bold text-slate-400 uppercase tracking-wider">Historial de Movimientos</h4>
                                    <div className="inline-flex bg-slate-100 p-0.5 rounded-lg text-[11px] font-semibold">
                                        <button
                                            type="button"
                                            onClick={() => setHistoryFilter('all')}
                                            className={`px-2.5 py-1 rounded-md transition-colors ${historyFilter === 'all' ? 'bg-white text-slate-800 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
                                        >
                                            Todo ({selectedLoanHistory.payments.length + calculations.breakdown.length + 1})
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => setHistoryFilter('payments')}
                                            className={`px-2.5 py-1 rounded-md transition-colors ${historyFilter === 'payments' ? 'bg-white text-slate-800 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
                                        >
                                            Solo abonos ({selectedLoanHistory.payments.length})
                                        </button>
                                    </div>
                                </div>
                                <div className="max-h-[50vh] overflow-y-auto pr-1 space-y-2">
                                    {(() => {
                                        const initialBalance = selectedLoanHistory.amount + calculations.baseInterest;
                                        let runningBalance = initialBalance;
                                        const rawTransactions = [
                                            ...selectedLoanHistory.payments.map(p => ({
                                                ...p,
                                                type: 'payment' as const,
                                                dateObj: new Date(p.date),
                                                principalInCutoff: 0,
                                                monthIndex: 0
                                            })),
                                            ...(calculations.breakdown || []).map((b, idx) => ({
                                                id: `int-${idx}-${new Date(b.date).getTime()}`,
                                                loanId: selectedLoanHistory.id,
                                                type: 'charge' as const,
                                                paymentType: 'interest_charge' as const,
                                                amount: b.interest,
                                                date: b.date.toISOString(),
                                                dateObj: new Date(b.date),
                                                principalInCutoff: b.principal,
                                                monthIndex: idx + 1
                                            }))
                                        ].sort((a, b) => a.dateObj.getTime() - b.dateObj.getTime());

                                        const transactionsWithBalance = rawTransactions.map(t => {
                                            if (t.type === 'charge') {
                                                runningBalance += t.amount;
                                            } else {
                                                runningBalance -= t.amount;
                                            }
                                            return { ...t, postBalance: Math.max(0, runningBalance) };
                                        });

                                        const initialEvent = {
                                            id: `loan-start-${selectedLoanHistory.id}`,
                                            loanId: selectedLoanHistory.id,
                                            type: 'initial' as const,
                                            paymentType: 'initial' as const,
                                            amount: initialBalance,
                                            date: selectedLoanHistory.startDate,
                                            dateObj: new Date(selectedLoanHistory.startDate),
                                            principalInCutoff: selectedLoanHistory.amount,
                                            monthIndex: 0,
                                            postBalance: initialBalance
                                        };

                                        const displayTransactions = historyFilter === 'payments'
                                            ? transactionsWithBalance.filter(t => t.type === 'payment').reverse()
                                            : [initialEvent, ...transactionsWithBalance].reverse();

                                        if (displayTransactions.length === 0) {
                                            return (
                                                <div className="text-center py-8 bg-slate-50 rounded-xl border border-dashed border-slate-200">
                                                    <p className="text-sm text-slate-400 font-medium">No hay pagos registrados</p>
                                                </div>
                                            );
                                        }

                                        return displayTransactions.map((item) => {
                                            if (item.type === 'initial') {
                                                return (
                                                    <div key={item.id} className="flex justify-between items-center p-3 border rounded-xl bg-slate-50/80 border-slate-200/80">
                                                        <div className="flex items-center gap-3">
                                                            <div className="w-8 h-8 rounded-full flex items-center justify-center border bg-slate-100 text-slate-600 border-slate-200">
                                                                <Clock size={14} />
                                                            </div>
                                                            <div>
                                                                <p className="font-bold text-sm text-slate-800">
                                                                    Préstamo inicial + interés base
                                                                </p>
                                                                <div className="flex items-center gap-2">
                                                                    <span className="text-[9px] font-bold px-1.5 py-px rounded-md uppercase tracking-wide bg-slate-200 text-slate-700">
                                                                        ${selectedLoanHistory.amount.toFixed(2)} + ${calculations.baseInterest.toFixed(2)}
                                                                    </span>
                                                                    <span className="text-[10px] text-slate-400">
                                                                        {item.dateObj.toLocaleDateString()}
                                                                    </span>
                                                                </div>
                                                            </div>
                                                        </div>
                                                        <div className="text-right">
                                                            <p className="text-[10px] text-slate-400 font-medium uppercase tracking-wider">Saldo inicial</p>
                                                            <p className="font-bold text-slate-700 text-sm">${item.postBalance.toFixed(2)}</p>
                                                        </div>
                                                    </div>
                                                );
                                            }

                                            if (item.type === 'charge') {
                                                return (
                                                    <div key={item.id} className="flex justify-between items-center p-3 border rounded-xl bg-red-50/40 border-red-100">
                                                        <div className="flex items-center gap-3">
                                                            <div className="w-8 h-8 rounded-full flex items-center justify-center border bg-red-100 text-red-600 border-red-200">
                                                                <AlertTriangle size={14} />
                                                            </div>
                                                            <div>
                                                                <p className="font-bold text-sm text-red-700">
                                                                    +${item.amount.toFixed(2)}
                                                                </p>
                                                                <div className="flex items-center gap-2">
                                                                    <span className="text-[9px] font-bold px-1.5 py-px rounded-md uppercase tracking-wide bg-red-100 text-red-700">
                                                                        Cargo Mora Mes {item.monthIndex}
                                                                    </span>
                                                                    <span className="text-[10px] text-red-500">
                                                                        {item.dateObj.toLocaleDateString()}
                                                                    </span>
                                                                </div>
                                                            </div>
                                                        </div>
                                                        <div className="text-right">
                                                            <p className="text-[10px] text-red-400 font-medium uppercase tracking-wider">Nuevo saldo</p>
                                                            <p className="font-bold text-red-700 text-sm">${item.postBalance.toFixed(2)}</p>
                                                        </div>
                                                    </div>
                                                );
                                            }

                                            return (
                                                <div key={item.id} className="flex justify-between items-center p-3 border rounded-xl transition-all group bg-white border-slate-100 hover:border-slate-200 hover:shadow-sm">
                                                    <div className="flex items-center gap-3">
                                                        <div className={`w-8 h-8 rounded-full flex items-center justify-center border ${item.paymentType === 'principal' ? 'bg-blue-50 text-blue-600 border-blue-100' : 'bg-purple-50 text-purple-600 border-purple-100'}`}>
                                                            <DollarSign size={14} strokeWidth={2.5} />
                                                        </div>
                                                        <div>
                                                            <p className="font-bold text-sm text-slate-800">
                                                                -${item.amount.toFixed(2)}
                                                            </p>
                                                            <div className="flex items-center gap-2">
                                                                <span className={`text-[9px] font-bold px-1.5 py-px rounded-md uppercase tracking-wide ${item.paymentType === 'principal' ? 'bg-blue-100 text-blue-700' : 'bg-purple-100 text-purple-700'}`}>
                                                                    {item.paymentType === 'principal' ? 'Abono Capital' : 'Abono Interés'}
                                                                </span>
                                                                <span className="text-[10px] text-slate-400">
                                                                    {item.dateObj.toLocaleDateString()}
                                                                </span>
                                                            </div>
                                                        </div>
                                                    </div>

                                                    <div className="flex items-center gap-3 sm:gap-4">
                                                        <div className="text-right">
                                                            <p className="text-[10px] text-slate-400 font-medium uppercase tracking-wider">Restante</p>
                                                            <p className="font-bold text-slate-600 text-sm">${item.postBalance.toFixed(2)}</p>
                                                        </div>

                                                        {currentUser?.role !== 'socio' && (
                                                            <div className="flex items-center gap-1 bg-white shadow-sm border border-slate-100 rounded-lg p-0.5">
                                                                <button
                                                                    type="button"
                                                                    onClick={() => {
                                                                        setSelectedLoanId(selectedLoanHistory.id);
                                                                        setEditingPaymentId(item.id);
                                                                        setEditingPaymentType(item.paymentType as 'principal' | 'interest' | null);
                                                                        if (item.paymentType === 'principal') {
                                                                            setPaymentPrincipalAmount(item.amount);
                                                                            setPaymentInterestAmount(0);
                                                                        } else {
                                                                            setPaymentPrincipalAmount(0);
                                                                            setPaymentInterestAmount(item.amount);
                                                                        }
                                                                        setPaymentDate(toLocalInputDate(item.dateObj));
                                                                        setIsEditingPayment(true);
                                                                        setPaymentModalOpen(true);
                                                                    }}
                                                                    className="p-1.5 text-blue-500 hover:text-blue-700 hover:bg-blue-50 rounded-md transition-colors"
                                                                    title="Editar pago"
                                                                >
                                                                    <Edit2 size={14} />
                                                                </button>
                                                                <div className="w-px h-3 bg-slate-200" />
                                                                <button
                                                                    type="button"
                                                                    onClick={(e) => {
                                                                        e.stopPropagation();
                                                                        setPaymentToDelete({
                                                                            loanId: selectedLoanHistory.id,
                                                                            paymentId: item.id,
                                                                            amount: item.amount,
                                                                            paymentType: item.paymentType as 'principal' | 'interest',
                                                                            dateLabel: item.dateObj.toLocaleDateString()
                                                                        });
                                                                        setDeleteConfirmOpen(true);
                                                                    }}
                                                                    className="p-1.5 text-rose-500 hover:text-rose-700 hover:bg-rose-50 rounded-md transition-colors"
                                                                    title="Eliminar pago"
                                                                >
                                                                    <Trash2 size={14} />
                                                                </button>
                                                            </div>
                                                        )}
                                                    </div>
                                                </div>
                                            );
                                        });
                                    })()}
                                </div>
                            </div>
                        </div>
                    );
                })()}
            </Modal >
        </div >
    );
};

export default Loans;
