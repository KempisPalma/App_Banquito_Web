import React, { useMemo, useState } from 'react';
import { useBanquito } from '../context/BanquitoContext';
import { Card } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import Modal from '../components/Modal';
import type { Expense } from '../types';
import { Plus, Receipt, Calendar, Edit2, Trash2, AlertTriangle, Tag, FileText, DollarSign, Users, Search, X } from 'lucide-react';
import { motion } from 'framer-motion';

const EXPENSE_CATEGORIES = [
    'Papelería e Impresiones',
    'Depósitos y Transferencias',
    'Comisiones Bancarias',
    'Organización y Reuniones',
    'Premios y Eventos',
    'Transporte y Envíos',
    'Suministros',
    'Mantenimiento',
    'Otros'
];

const MONTHS = [
    'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
    'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'
];

const getTodayString = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const toInputDate = (dateStr?: string) => {
    if (!dateStr) return getTodayString();
    if (/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return dateStr;
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return getTodayString();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const isUtcMidnight = (dateStr: string): boolean =>
    /^\d{4}-\d{2}-\d{2}$/.test(dateStr) || /T00:00:00(\.0+)?(Z|\+00:00)?$/i.test(dateStr);

const getExpenseDateParts = (dateStr: string) => {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) {
        const now = new Date();
        return { year: now.getFullYear(), month: now.getMonth(), formatted: '-' };
    }
    if (isUtcMidnight(dateStr)) {
        const dd = String(d.getUTCDate()).padStart(2, '0');
        const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
        return { year: d.getUTCFullYear(), month: d.getUTCMonth(), formatted: `${dd}/${mm}/${d.getUTCFullYear()}` };
    }
    const dd = String(d.getDate()).padStart(2, '0');
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    return { year: d.getFullYear(), month: d.getMonth(), formatted: `${dd}/${mm}/${d.getFullYear()}` };
};

const Expenses: React.FC = () => {
    const { expenses, members, currentUser, addExpense, updateExpense, deleteExpense } = useBanquito();

    const canManage = currentUser?.role !== 'socio';

    const [selectedYear, setSelectedYear] = useState<number>(new Date().getFullYear());
    const [selectedMonth, setSelectedMonth] = useState<number>(-1);
    const [selectedCategory, setSelectedCategory] = useState<string>('all');
    const [searchTerm, setSearchTerm] = useState<string>('');

    const [isModalOpen, setIsModalOpen] = useState(false);
    const [editingExpenseId, setEditingExpenseId] = useState<string | null>(null);
    const [isSaving, setIsSaving] = useState(false);
    const [formError, setFormError] = useState('');
    const [formData, setFormData] = useState({
        description: '',
        category: EXPENSE_CATEGORIES[0],
        amount: '',
        date: getTodayString(),
        notes: ''
    });

    const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
    const [expenseToDelete, setExpenseToDelete] = useState<Expense | null>(null);
    const [deleteError, setDeleteError] = useState('');

    const totalActions = useMemo(() => {
        return members.reduce((acc, m) => {
            const count = m.aliases && m.aliases.length > 0 ? m.aliases.length : 1;
            return acc + count;
        }, 0);
    }, [members]);

    const yearExpenses = useMemo(() => {
        return expenses.filter(e => getExpenseDateParts(e.date).year === selectedYear);
    }, [expenses, selectedYear]);

    const filteredExpenses = useMemo(() => {
        const q = searchTerm.trim().toLowerCase();
        return yearExpenses
            .filter(e => {
                const parts = getExpenseDateParts(e.date);
                const matchesMonth = selectedMonth === -1 || parts.month === selectedMonth;
                const matchesCategory = selectedCategory === 'all' || e.category === selectedCategory;
                const matchesSearch = !q ||
                    e.description.toLowerCase().includes(q) ||
                    (e.category || '').toLowerCase().includes(q) ||
                    (e.notes || '').toLowerCase().includes(q) ||
                    e.amount.toFixed(2).includes(q);
                return matchesMonth && matchesCategory && matchesSearch;
            })
            .slice()
            .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
    }, [yearExpenses, selectedMonth, selectedCategory, searchTerm]);

    const totalYearExpenses = useMemo(
        () => yearExpenses.reduce((acc, e) => acc + e.amount, 0),
        [yearExpenses]
    );

    const totalFilteredExpenses = useMemo(
        () => filteredExpenses.reduce((acc, e) => acc + e.amount, 0),
        [filteredExpenses]
    );

    const expensePerAction = totalActions > 0 ? totalYearExpenses / totalActions : 0;

    const yearOptions = Array.from({ length: 7 }, (_, i) => new Date().getFullYear() - 2 + i);

    const openCreateModal = () => {
        setEditingExpenseId(null);
        setFormError('');
        setFormData({
            description: '',
            category: EXPENSE_CATEGORIES[0],
            amount: '',
            date: getTodayString(),
            notes: ''
        });
        setIsModalOpen(true);
    };

    const openEditModal = (expense: Expense) => {
        setEditingExpenseId(expense.id);
        setFormError('');
        setFormData({
            description: expense.description,
            category: expense.category || EXPENSE_CATEGORIES[0],
            amount: String(expense.amount),
            date: toInputDate(expense.date),
            notes: expense.notes || ''
        });
        setIsModalOpen(true);
    };

    const closeModal = () => {
        setIsModalOpen(false);
        setEditingExpenseId(null);
        setFormError('');
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setFormError('');

        const amountNum = parseFloat(formData.amount);
        if (!formData.description.trim()) {
            setFormError('Ingresa una descripción del gasto.');
            return;
        }
        if (isNaN(amountNum) || amountNum <= 0) {
            setFormError('Ingresa un monto válido mayor a $0.00.');
            return;
        }

        const todayStr = getTodayString();
        const dateIso = formData.date === todayStr
            ? new Date().toISOString()
            : new Date(formData.date + 'T00:00:00').toISOString();

        setIsSaving(true);
        const payload = {
            description: formData.description.trim(),
            category: formData.category,
            amount: amountNum,
            date: dateIso,
            notes: formData.notes.trim() || undefined
        };

        const result = editingExpenseId
            ? await updateExpense(editingExpenseId, payload)
            : await addExpense(payload);
        setIsSaving(false);

        if (!result.success) {
            setFormError(result.error || 'No se pudo guardar el gasto.');
            return;
        }

        closeModal();
    };

    const handleAskDelete = (expense: Expense) => {
        setExpenseToDelete(expense);
        setDeleteError('');
        setDeleteConfirmOpen(true);
    };

    const confirmDelete = async () => {
        if (!expenseToDelete) return;
        const result = await deleteExpense(expenseToDelete.id);
        if (!result.success) {
            setDeleteError(result.error || 'No se pudo eliminar el gasto.');
            return;
        }
        setDeleteConfirmOpen(false);
        setExpenseToDelete(null);
    };

    const getCategoryBadgeStyle = (category: string) => {
        switch (category) {
            case 'Papelería e Impresiones':
                return 'bg-blue-50 text-blue-700 border-blue-100';
            case 'Depósitos y Transferencias':
                return 'bg-indigo-50 text-indigo-700 border-indigo-100';
            case 'Comisiones Bancarias':
                return 'bg-rose-50 text-rose-700 border-rose-100';
            case 'Organización y Reuniones':
                return 'bg-purple-50 text-purple-700 border-purple-100';
            case 'Premios y Eventos':
                return 'bg-pink-50 text-pink-700 border-pink-100';
            case 'Transporte y Envíos':
                return 'bg-amber-50 text-amber-700 border-amber-100';
            case 'Suministros':
                return 'bg-emerald-50 text-emerald-700 border-emerald-100';
            case 'Mantenimiento':
                return 'bg-cyan-50 text-cyan-700 border-cyan-100';
            default:
                return 'bg-slate-100 text-slate-700 border-slate-200';
        }
    };

    return (
        <div className="space-y-8 w-full min-w-0">
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                <div>
                    <h1 className="text-3xl font-bold text-slate-900">Gastos del Banquito</h1>
                    <p className="text-slate-500 mt-1">
                        Registro de gastos operativos (impresiones, papelería, depósitos, transferencias, etc.). Se descuentan de caja y se dividen entre las acciones.
                    </p>
                </div>

                <div className="flex flex-wrap items-center gap-3 w-full sm:w-auto">
                    <div className="relative flex-1 sm:flex-none sm:w-64">
                        <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                        <input
                            type="text"
                            value={searchTerm}
                            onChange={(e) => setSearchTerm(e.target.value)}
                            placeholder="Buscar gasto, categoría o nota..."
                            className="w-full pl-9 pr-8 py-2 bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500 text-slate-700 text-sm"
                        />
                        {searchTerm && (
                            <button
                                type="button"
                                onClick={() => setSearchTerm('')}
                                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                                title="Limpiar búsqueda"
                            >
                                <X size={14} />
                            </button>
                        )}
                    </div>

                    <select
                        value={selectedYear}
                        onChange={(e) => setSelectedYear(Number(e.target.value))}
                        className="px-4 py-2 bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500 text-slate-700 font-medium"
                    >
                        {yearOptions.map(year => (
                            <option key={year} value={year}>{year}</option>
                        ))}
                    </select>

                    <select
                        value={selectedMonth}
                        onChange={(e) => setSelectedMonth(Number(e.target.value))}
                        className="px-4 py-2 bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500 text-slate-700 font-medium"
                    >
                        <option value={-1}>Todo el año</option>
                        {MONTHS.map((m, idx) => (
                            <option key={idx} value={idx}>{m}</option>
                        ))}
                    </select>

                    <select
                        value={selectedCategory}
                        onChange={(e) => setSelectedCategory(e.target.value)}
                        className="px-4 py-2 bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500 text-slate-700 font-medium"
                    >
                        <option value="all">Todas las categorías</option>
                        {EXPENSE_CATEGORIES.map(cat => (
                            <option key={cat} value={cat}>{cat}</option>
                        ))}
                    </select>

                    {canManage && (
                        <Button
                            onClick={openCreateModal}
                            className="bg-rose-600 hover:bg-rose-700 shadow-lg shadow-rose-500/20 focus:ring-rose-500"
                        >
                            <Plus size={20} className="mr-2" />
                            Registrar Gasto
                        </Button>
                    )}
                </div>
            </div>

            {/* Summary Cards */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                <Card className="border border-rose-100 bg-white">
                    <div className="flex items-start justify-between">
                        <div>
                            <p className="text-sm font-medium text-slate-500">Total Gastos {selectedYear}</p>
                            <h3 className="text-3xl font-black text-rose-600 mt-1">${totalYearExpenses.toFixed(2)}</h3>
                            <p className="text-xs text-slate-400 mt-1">{yearExpenses.length} gasto(s) registrados en el año</p>
                        </div>
                        <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-rose-500 to-rose-600 flex items-center justify-center shadow-lg shadow-rose-500/25">
                            <Receipt size={22} className="text-white" />
                        </div>
                    </div>
                </Card>

                <Card className="border border-amber-100 bg-white">
                    <div className="flex items-start justify-between">
                        <div>
                            <p className="text-sm font-medium text-slate-500">
                                {selectedMonth === -1 ? 'Total Filtrado' : `Gastos de ${MONTHS[selectedMonth]}`}
                            </p>
                            <h3 className="text-3xl font-black text-slate-800 mt-1">${totalFilteredExpenses.toFixed(2)}</h3>
                            <p className="text-xs text-slate-400 mt-1">{filteredExpenses.length} registro(s) mostrados</p>
                        </div>
                        <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-amber-500 to-orange-500 flex items-center justify-center shadow-lg shadow-amber-500/25">
                            <DollarSign size={22} className="text-white" />
                        </div>
                    </div>
                </Card>

                <Card className="border border-indigo-100 bg-white">
                    <div className="flex items-start justify-between">
                        <div>
                            <p className="text-sm font-medium text-slate-500">Descuento por Acción ({selectedYear})</p>
                            <h3 className="text-3xl font-black text-indigo-700 mt-1">-${expensePerAction.toFixed(2)}</h3>
                            <p className="text-xs text-slate-400 mt-1">Dividido en partes iguales ({totalActions} acciones)</p>
                        </div>
                        <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-indigo-500 to-indigo-600 flex items-center justify-center shadow-lg shadow-indigo-500/25">
                            <Users size={22} className="text-white" />
                        </div>
                    </div>
                </Card>
            </div>

            {/* Expenses List */}
            {filteredExpenses.length === 0 ? (
                <Card className="p-12 text-center text-slate-500 flex flex-col items-center justify-center border-dashed border-2 border-slate-200 bg-slate-50/50">
                    <div className="w-20 h-20 bg-rose-100 text-rose-500 rounded-full flex items-center justify-center mb-5">
                        <Receipt size={38} />
                    </div>
                    <h3 className="text-xl font-bold text-slate-800 mb-2">No hay gastos registrados</h3>
                    <p className="max-w-md mx-auto mb-6 text-sm">
                        {selectedMonth === -1
                            ? `No se han registrado gastos operativos en ${selectedYear}.`
                            : `No hay gastos en ${MONTHS[selectedMonth]} ${selectedYear} para el filtro actual.`}
                    </p>
                    {canManage && (
                        <Button
                            onClick={openCreateModal}
                            variant="outline"
                            className="border-rose-200 text-rose-600 hover:bg-rose-50"
                        >
                            Registrar primer gasto
                        </Button>
                    )}
                </Card>
            ) : (
                <Card className="overflow-hidden border border-slate-200/70 shadow-lg shadow-slate-200/40" padding="none">
                    <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse">
                            <thead>
                                <tr className="bg-slate-50 border-b border-slate-200/70 text-xs font-semibold text-slate-500 uppercase tracking-wider">
                                    <th className="px-6 py-4">Fecha</th>
                                    <th className="px-6 py-4">Descripción</th>
                                    <th className="px-6 py-4">Categoría</th>
                                    <th className="px-6 py-4">Notas</th>
                                    <th className="px-6 py-4 text-right">Monto</th>
                                    {canManage && <th className="px-6 py-4 text-center">Acciones</th>}
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                                {filteredExpenses.map((expense, idx) => {
                                    const dateParts = getExpenseDateParts(expense.date);
                                    return (
                                        <motion.tr
                                            key={expense.id}
                                            initial={{ opacity: 0, y: 6 }}
                                            animate={{ opacity: 1, y: 0 }}
                                            transition={{ delay: idx * 0.02 }}
                                            className="hover:bg-rose-50/30 transition-colors"
                                        >
                                            <td className="px-6 py-4 whitespace-nowrap text-sm text-slate-600">
                                                <span className="inline-flex items-center gap-1.5">
                                                    <Calendar size={14} className="text-slate-400" />
                                                    {dateParts.formatted}
                                                </span>
                                            </td>
                                            <td className="px-6 py-4 font-semibold text-slate-800">
                                                {expense.description}
                                            </td>
                                            <td className="px-6 py-4 whitespace-nowrap">
                                                <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold border ${getCategoryBadgeStyle(expense.category)}`}>
                                                    <Tag size={11} />
                                                    {expense.category}
                                                </span>
                                            </td>
                                            <td className="px-6 py-4 text-sm text-slate-500 max-w-xs truncate">
                                                {expense.notes || '—'}
                                            </td>
                                            <td className="px-6 py-4 text-right whitespace-nowrap">
                                                <span className="font-bold text-rose-600 text-base">
                                                    -${expense.amount.toFixed(2)}
                                                </span>
                                            </td>
                                            {canManage && (
                                                <td className="px-6 py-4 text-center whitespace-nowrap">
                                                    <div className="inline-flex items-center gap-1 bg-white border border-slate-100 rounded-lg p-0.5 shadow-sm">
                                                        <button
                                                            type="button"
                                                            onClick={() => openEditModal(expense)}
                                                            className="p-1.5 text-blue-500 hover:text-blue-700 hover:bg-blue-50 rounded-md transition-colors"
                                                            title="Editar gasto"
                                                        >
                                                            <Edit2 size={15} />
                                                        </button>
                                                        <div className="w-px h-3 bg-slate-200" />
                                                        <button
                                                            type="button"
                                                            onClick={() => handleAskDelete(expense)}
                                                            className="p-1.5 text-rose-500 hover:text-rose-700 hover:bg-rose-50 rounded-md transition-colors"
                                                            title="Eliminar gasto"
                                                        >
                                                            <Trash2 size={15} />
                                                        </button>
                                                    </div>
                                                </td>
                                            )}
                                        </motion.tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                </Card>
            )}

            {/* Create / Edit Expense Modal */}
            <Modal
                isOpen={isModalOpen}
                onClose={closeModal}
                title={editingExpenseId ? 'Editar Gasto' : 'Registrar Gasto'}
            >
                <form onSubmit={handleSubmit} className="space-y-4">
                    {formError && (
                        <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700 font-medium">
                            {formError}
                        </div>
                    )}

                    <div>
                        <label className="block text-sm font-medium text-slate-700 mb-1.5">Descripción *</label>
                        <input
                            type="text"
                            required
                            value={formData.description}
                            onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                            placeholder="Ej. Impresión de boletos / Compra de hojas"
                            className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500 transition-all"
                        />
                    </div>

                    <div className="grid grid-cols-2 gap-4">
                        <div>
                            <label className="block text-sm font-medium text-slate-700 mb-1.5">Monto ($) *</label>
                            <div className="relative">
                                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 font-bold">$</span>
                                <input
                                    type="number"
                                    required
                                    min="0.01"
                                    step="0.01"
                                    value={formData.amount}
                                    onChange={(e) => setFormData({ ...formData, amount: e.target.value })}
                                    placeholder="0.00"
                                    className="w-full pl-8 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500 transition-all"
                                />
                            </div>
                        </div>

                        <div>
                            <label className="block text-sm font-medium text-slate-700 mb-1.5">Fecha *</label>
                            <input
                                type="date"
                                required
                                value={formData.date}
                                onChange={(e) => setFormData({ ...formData, date: e.target.value })}
                                className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500 transition-all"
                            />
                        </div>
                    </div>

                    <div>
                        <label className="block text-sm font-medium text-slate-700 mb-1.5">Categoría</label>
                        <select
                            value={formData.category}
                            onChange={(e) => setFormData({ ...formData, category: e.target.value })}
                            className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500 transition-all"
                        >
                            {EXPENSE_CATEGORIES.map(cat => (
                                <option key={cat} value={cat}>{cat}</option>
                            ))}
                        </select>
                    </div>

                    <div>
                        <label className="block text-sm font-medium text-slate-700 mb-1.5 flex items-center gap-1.5">
                            <FileText size={14} className="text-slate-400" />
                            Notas / Detalle adicional (Opcional)
                        </label>
                        <textarea
                            rows={2}
                            value={formData.notes}
                            onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                            placeholder="Ej. Comprobante o detalle de en qué se utilizó"
                            className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500 transition-all resize-none"
                        />
                    </div>

                    <div className="flex justify-end gap-3 pt-2">
                        <Button type="button" variant="ghost" onClick={closeModal} disabled={isSaving}>
                            Cancelar
                        </Button>
                        <Button
                            type="submit"
                            disabled={isSaving}
                            className="bg-rose-600 hover:bg-rose-700 focus:ring-rose-500"
                        >
                            {isSaving ? 'Guardando...' : editingExpenseId ? 'Guardar Cambios' : 'Registrar Gasto'}
                        </Button>
                    </div>
                </form>
            </Modal>

            {/* Delete Confirmation Modal */}
            <Modal
                isOpen={deleteConfirmOpen}
                onClose={() => {
                    setDeleteConfirmOpen(false);
                    setExpenseToDelete(null);
                    setDeleteError('');
                }}
                title=""
            >
                <div className="text-center py-4">
                    <div className="mx-auto w-16 h-16 rounded-full bg-red-100 flex items-center justify-center mb-4">
                        <AlertTriangle className="text-red-600" size={32} />
                    </div>
                    <h3 className="text-xl font-bold text-slate-900 mb-2">¿Eliminar este gasto?</h3>
                    <p className="text-slate-600 mb-1">Esta acción no se puede deshacer y ajustará el dinero en caja.</p>
                    {deleteError && (
                        <p className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg p-2 mt-3">
                            {deleteError}
                        </p>
                    )}
                    {expenseToDelete && (
                        <div className="mt-4 p-4 bg-slate-50 rounded-xl space-y-1">
                            <p className="text-sm font-semibold text-slate-800">{expenseToDelete.description}</p>
                            <p className="text-2xl font-bold text-rose-600">${expenseToDelete.amount.toFixed(2)}</p>
                        </div>
                    )}
                    <div className="flex gap-3 mt-6">
                        <Button
                            type="button"
                            variant="ghost"
                            onClick={() => {
                                setDeleteConfirmOpen(false);
                                setExpenseToDelete(null);
                                setDeleteError('');
                            }}
                            className="flex-1"
                        >
                            Cancelar
                        </Button>
                        <Button
                            type="button"
                            onClick={confirmDelete}
                            className="flex-1 bg-red-600 hover:bg-red-700"
                        >
                            Sí, Eliminar
                        </Button>
                    </div>
                </div>
            </Modal>
        </div>
    );
};

export default Expenses;
