import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import type { Member, WeeklyPayment, MonthlyFee, Activity, MemberActivity, Loan, User, Expense } from '../types';

const API_BASE = '/api';

interface BanquitoContextType {
    members: Member[];
    weeklyPayments: WeeklyPayment[];
    monthlyFees: MonthlyFee[];
    activities: Activity[];
    memberActivities: MemberActivity[];
    loans: Loan[];
    expenses: Expense[];
    isLoading: boolean;

    // Auth State
    users: User[];
    currentUser: User | null;

    // Auth Actions
    login: (username: string, password: string) => Promise<{ success: boolean; error?: string }>;
    logout: () => void;
    registerMember: (cedula: string, username: string, password: string) => Promise<{ success: boolean; error?: string }>;
    addUser: (user: Omit<User, 'id'>) => Promise<void>;
    updateUser: (id: string, data: Partial<User>) => Promise<void>;
    deleteUser: (id: string) => Promise<void>;

    addMember: (name: string, cedula?: string, aliases?: string[], phone?: string, active?: boolean, joinedDate?: string) => Promise<void>;
    updateMember: (id: string, data: Partial<Member>) => Promise<void>;
    deleteMember: (id: string) => Promise<void>;

    recordWeeklyPayment: (memberId: string, year: number, month: number, week: number, amount: number, actionAlias?: string) => void;
    recordMonthlyFee: (memberId: string, year: number, month: number, amount: number, actionAlias?: string) => void;

    addActivity: (activity: Omit<Activity, 'id'>) => Promise<void>;
    updateActivity: (id: string, data: Partial<Activity>) => Promise<void>;
    deleteActivity: (id: string) => Promise<void>;
    updateMemberActivity: (data: MemberActivity) => Promise<void>;

    addLoan: (loan: Omit<Loan, 'id'>) => Promise<void>;
    updateLoan: (id: string, data: Partial<Loan>) => Promise<void>;
    deleteLoan: (id: string) => Promise<void>;
    addLoanPayment: (loanId: string, amount: number, paymentType: 'principal' | 'interest', date?: string) => Promise<void>;
    updateLoanPayment: (loanId: string, paymentId: string, amount: number, paymentType: 'principal' | 'interest', date?: string) => Promise<void>;
    deleteLoanPayment: (loanId: string, paymentId: string) => Promise<void>;

    addExpense: (expense: Omit<Expense, 'id'>) => Promise<{ success: boolean; error?: string }>;
    updateExpense: (id: string, data: Partial<Expense>) => Promise<{ success: boolean; error?: string }>;
    deleteExpense: (id: string) => Promise<{ success: boolean; error?: string }>;

    // Data handling
    migrateData: () => Promise<void>;
    importBackup: (data: unknown) => Promise<{ success: boolean; error?: string }>;
}

const BanquitoContext = createContext<BanquitoContextType | undefined>(undefined);

export const BanquitoProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
    const [members, setMembers] = useState<Member[]>([]);
    const [weeklyPayments, setWeeklyPayments] = useState<WeeklyPayment[]>([]);
    const [monthlyFees, setMonthlyFees] = useState<MonthlyFee[]>([]);
    const [activities, setActivities] = useState<Activity[]>([]);
    const [memberActivities, setMemberActivities] = useState<MemberActivity[]>([]);
    const [loans, setLoans] = useState<Loan[]>([]);
    const [expenses, setExpenses] = useState<Expense[]>([]);
    const [users, setUsers] = useState<User[]>([]);
    const [currentUser, setCurrentUser] = useState<User | null>(() => {
        try {
            const saved = localStorage.getItem('banquito_current_user');
            return saved ? JSON.parse(saved) : null;
        } catch {
            return null;
        }
    });
    const [isLoading, setIsLoading] = useState(true);

    // Debounced + serialized persistence queue per key (prevents input lag & race conditions)
    const persistTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
    const pendingTasksRef = useRef<Map<string, () => Promise<void>>>(new Map());
    const inFlightKeysRef = useRef<Set<string>>(new Set());

    const runPersistKey = useCallback(async (key: string) => {
        if (inFlightKeysRef.current.has(key)) return;
        const task = pendingTasksRef.current.get(key);
        if (!task) return;

        pendingTasksRef.current.delete(key);
        inFlightKeysRef.current.add(key);
        try {
            await task();
        } catch (error) {
            console.error(`Error persisting ${key}:`, error);
        } finally {
            inFlightKeysRef.current.delete(key);
            if (pendingTasksRef.current.has(key)) {
                void runPersistKey(key);
            }
        }
    }, []);

    const schedulePersist = useCallback((key: string, task: () => Promise<void>, delayMs = 350) => {
        const existingTimer = persistTimersRef.current.get(key);
        if (existingTimer) clearTimeout(existingTimer);

        pendingTasksRef.current.set(key, task);
        const timer = setTimeout(() => {
            persistTimersRef.current.delete(key);
            void runPersistKey(key);
        }, delayMs);
        persistTimersRef.current.set(key, timer);
    }, [runPersistKey]);

    useEffect(() => {
        const flushPendingSaves = () => {
            persistTimersRef.current.forEach((timer, key) => {
                clearTimeout(timer);
                persistTimersRef.current.delete(key);
                void runPersistKey(key);
            });
        };

        window.addEventListener('pagehide', flushPendingSaves);
        return () => {
            window.removeEventListener('pagehide', flushPendingSaves);
            flushPendingSaves();
        };
    }, [runPersistKey]);

    // Load all data from API atomically (1 request via /api/bootstrap with fallback)
    const loadData = useCallback(async (attempt = 1): Promise<void> => {
        try {
            const bootstrapRes = await fetch(`${API_BASE}/bootstrap`, { cache: 'no-store' });
            if (bootstrapRes.ok) {
                const data = await bootstrapRes.json();
                setMembers(data.members || []);
                setWeeklyPayments(data.weeklyPayments || []);
                setMonthlyFees(data.monthlyFees || []);
                setActivities(data.activities || []);
                setMemberActivities(data.memberActivities || []);
                setLoans(data.loans || []);
                setUsers(data.users || []);
                setExpenses(data.expenses || []);
                return;
            }

            // Fallback to individual endpoints, resolving all JSON payloads before updating state
            const responses = await Promise.all([
                fetch(`${API_BASE}/members`, { cache: 'no-store' }),
                fetch(`${API_BASE}/payments/weekly`, { cache: 'no-store' }),
                fetch(`${API_BASE}/payments/monthly`, { cache: 'no-store' }),
                fetch(`${API_BASE}/activities`, { cache: 'no-store' }),
                fetch(`${API_BASE}/member-activities`, { cache: 'no-store' }),
                fetch(`${API_BASE}/loans`, { cache: 'no-store' }),
                fetch(`${API_BASE}/users`, { cache: 'no-store' }),
                fetch(`${API_BASE}/expenses`, { cache: 'no-store' })
            ]);

            const [membersData, weeklyData, monthlyData, activitiesData, memberActData, loansData, usersData, expensesData] =
                await Promise.all(responses.map(r => (r.ok ? r.json() : Promise.resolve(null))));

            if (membersData) setMembers(membersData);
            if (weeklyData) setWeeklyPayments(weeklyData);
            if (monthlyData) setMonthlyFees(monthlyData);
            if (activitiesData) setActivities(activitiesData);
            if (memberActData) setMemberActivities(memberActData);
            if (loansData) setLoans(loansData);
            if (usersData) setUsers(usersData);
            if (expensesData) setExpenses(expensesData);
        } catch (error) {
            if (attempt < 2) {
                await new Promise(resolve => setTimeout(resolve, 1000));
                return loadData(attempt + 1);
            }
            console.error('Error loading data from API:', error);
        } finally {
            setIsLoading(false);
        }
    }, []);

    useEffect(() => {
        loadData();
    }, [loadData]);

    // Save current user to localStorage for session persistence
    useEffect(() => {
        if (currentUser) {
            localStorage.setItem('banquito_current_user', JSON.stringify(currentUser));
        } else {
            localStorage.removeItem('banquito_current_user');
        }
    }, [currentUser]);

    // ==================== AUTH ====================
    const login = async (username: string, password: string): Promise<{ success: boolean; error?: string }> => {
        try {
            const res = await fetch(`${API_BASE}/auth/login`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ username, password })
            });
            const data = await res.json();
            if (data.success) {
                setCurrentUser(data.user);
                return { success: true };
            }
            return { success: false, error: data.error || 'Credenciales inválidas' };
        } catch (err) {
            console.error('Login error:', err);
            return { success: false, error: 'Error de conexión con el servidor. Asegúrate de que el backend esté ejecutándose.' };
        }
    };

    const logout = () => {
        setCurrentUser(null);
    };

    const registerMember = async (cedula: string, username: string, password: string): Promise<{ success: boolean; error?: string }> => {
        try {
            const res = await fetch(`${API_BASE}/auth/register`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ cedula, username, password })
            });
            return await res.json();
        } catch {
            return { success: false, error: 'Error de conexión' };
        }
    };

    // ==================== USERS ====================
    const addUser = async (userData: Omit<User, 'id'>) => {
        try {
            const res = await fetch(`${API_BASE}/users`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(userData)
            });
            if (res.ok) {
                const newUser = await res.json();
                setUsers([...users, newUser]);
            }
        } catch (error) {
            console.error('Error adding user:', error);
        }
    };

    const updateUser = async (id: string, data: Partial<User>) => {
        try {
            const userToUpdate = users.find(u => u.id === id);
            if (!userToUpdate) return;

            const updated = { ...userToUpdate, ...data };
            const res = await fetch(`${API_BASE}/users/${id}`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(updated)
            });

            if (!res.ok) {
                const errData = await res.json();
                throw new Error(errData.error || 'Error al actualizar usuario');
            }

            setUsers(users.map(u => u.id === id ? updated : u));
            if (currentUser?.id === id) {
                setCurrentUser(updated);
            }
        } catch (error) {
            console.error('Error updating user:', error);
            alert(`Error: ${(error as Error).message}`);
            throw error; // Re-throw so caller knows it failed
        }
    };

    const deleteUser = async (id: string) => {
        try {
            await fetch(`${API_BASE}/users/${id}`, { method: 'DELETE' });
            setUsers(users.filter(u => u.id !== id));
        } catch (error) {
            console.error('Error deleting user:', error);
        }
    };

    // ==================== MEMBERS ====================
    const addMember = async (name: string, cedula?: string, aliases?: string[], phone?: string, active: boolean = true, joinedDate?: string) => {
        try {
            const res = await fetch(`${API_BASE}/members`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ name, cedula, aliases, phone, active, joinedDate })
            });
            if (res.ok) {
                const newMember = await res.json();
                setMembers([...members, newMember]);
                // Reload member activities
                const maRes = await fetch(`${API_BASE}/member-activities`);
                if (maRes.ok) setMemberActivities(await maRes.json());
            }
        } catch (error) {
            console.error('Error adding member:', error);
        }
    };

    const updateMember = async (id: string, data: Partial<Member>) => {
        try {
            const memberToUpdate = members.find(m => m.id === id);
            if (!memberToUpdate) return;

            const updated = { ...memberToUpdate, ...data };
            await fetch(`${API_BASE}/members/${id}`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(updated)
            });
            setMembers(members.map(m => m.id === id ? updated : m));

            // Reload member activities to reflect any new actions added
            const maRes = await fetch(`${API_BASE}/member-activities`);
            if (maRes.ok) setMemberActivities(await maRes.json());
        } catch (error) {
            console.error('Error updating member:', error);
        }
    };

    const deleteMember = async (id: string) => {
        try {
            const res = await fetch(`${API_BASE}/members/${id}`, { method: 'DELETE' });
            if (!res.ok) {
                const err = await res.json();
                throw new Error(err.error || 'Error deleting member');
            }
            setMembers(members.filter(m => m.id !== id));
            // Reload member activities to update activity statuses
            const maRes = await fetch(`${API_BASE}/member-activities`);
            if (maRes.ok) setMemberActivities(await maRes.json());
        } catch (error) {
            console.error('Error deleting member:', error);
            alert('No se pudo eliminar el socio. Intenta recargar la página.');
        }
    };

    // ==================== PAYMENTS ====================
    const recordWeeklyPayment = (memberId: string, year: number, month: number, week: number, amount: number, actionAlias?: string) => {
        const nowIso = new Date().toISOString();
        const normalizedAlias = actionAlias || '';
        const matchesCell = (p: WeeklyPayment) =>
            p.memberId === memberId &&
            p.year === year &&
            p.month === month &&
            p.week === week &&
            (p.actionAlias || '') === normalizedAlias;

        // Instant optimistic state update for responsive typing/clearing
        setWeeklyPayments(prev => {
            const existingIndex = prev.findIndex(matchesCell);
            if (existingIndex !== -1) {
                return prev.map((p, idx) => (idx === existingIndex ? { ...p, amount, date: nowIso } : p));
            }
            return [
                ...prev,
                {
                    id: `temp-weekly-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
                    memberId,
                    actionAlias,
                    year,
                    month,
                    week,
                    amount,
                    date: nowIso
                }
            ];
        });

        const cellKey = `weekly:${memberId}:${normalizedAlias}:${year}:${month}:${week}`;
        schedulePersist(cellKey, async () => {
            const res = await fetch(`${API_BASE}/payments/weekly`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                keepalive: true,
                body: JSON.stringify({ memberId, actionAlias, year, month, week, amount })
            });
            if (!res.ok) throw new Error('Error recording weekly payment');

            const data = await res.json();
            if (data?.id) {
                setWeeklyPayments(prev =>
                    prev.map(p => (matchesCell(p) && p.id.startsWith('temp-') ? { ...p, id: data.id } : p))
                );
            }
        });
    };

    const recordMonthlyFee = (memberId: string, year: number, month: number, amount: number, actionAlias?: string) => {
        const nowIso = new Date().toISOString();
        const normalizedAlias = actionAlias || '';
        const matchesCell = (f: MonthlyFee) =>
            f.memberId === memberId &&
            f.year === year &&
            f.month === month &&
            (f.actionAlias || '') === normalizedAlias;

        // Instant optimistic state update for responsive typing/clearing
        setMonthlyFees(prev => {
            const existingIndex = prev.findIndex(matchesCell);
            if (existingIndex !== -1) {
                return prev.map((f, idx) => (idx === existingIndex ? { ...f, amount, date: nowIso } : f));
            }
            return [
                ...prev,
                {
                    id: `temp-monthly-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
                    memberId,
                    actionAlias,
                    year,
                    month,
                    amount,
                    date: nowIso
                }
            ];
        });

        const cellKey = `monthly:${memberId}:${normalizedAlias}:${year}:${month}`;
        schedulePersist(cellKey, async () => {
            const res = await fetch(`${API_BASE}/payments/monthly`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                keepalive: true,
                body: JSON.stringify({ memberId, actionAlias, year, month, amount })
            });
            if (!res.ok) throw new Error('Error recording monthly fee');

            const data = await res.json();
            if (data?.id) {
                setMonthlyFees(prev =>
                    prev.map(f => (matchesCell(f) && f.id.startsWith('temp-') ? { ...f, id: data.id } : f))
                );
            }
        });
    };

    // ==================== ACTIVITIES ====================
    const addActivity = async (activityData: Omit<Activity, 'id'>) => {
        try {
            const res = await fetch(`${API_BASE}/activities`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(activityData)
            });
            if (res.ok) {
                const newActivity = await res.json();
                setActivities([...activities, newActivity]);
                // Reload member activities
                const maRes = await fetch(`${API_BASE}/member-activities`);
                if (maRes.ok) setMemberActivities(await maRes.json());
            }
        } catch (error) {
            console.error('Error adding activity:', error);
        }
    };

    const updateActivity = async (id: string, data: Partial<Activity>) => {
        try {
            const activityToUpdate = activities.find(a => a.id === id);
            if (!activityToUpdate) return;

            const updated = { ...activityToUpdate, ...data };
            await fetch(`${API_BASE}/activities/${id}`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(updated)
            });
            setActivities(activities.map(a => a.id === id ? updated : a));
        } catch (error) {
            console.error('Error updating activity:', error);
        }
    };

    const deleteActivity = async (id: string) => {
        try {
            await fetch(`${API_BASE}/activities/${id}`, { method: 'DELETE' });
            setActivities(activities.filter(a => a.id !== id));
            setMemberActivities(memberActivities.filter(ma => ma.activityId !== id));
        } catch (error) {
            console.error('Error deleting activity:', error);
        }
    };

    const updateMemberActivity = async (data: MemberActivity) => {
        // Instant optimistic update so ticket input doesn't lag
        setMemberActivities(prev => prev.map(ma => (ma.id === data.id ? data : ma)));

        schedulePersist(`member-activity:${data.id}`, async () => {
            const res = await fetch(`${API_BASE}/member-activities/${data.id}`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                keepalive: true,
                body: JSON.stringify(data)
            });
            if (!res.ok) throw new Error('Error updating member activity');
        });
    };

    // ==================== LOANS ====================
    const addLoan = async (loanData: Omit<Loan, 'id'>) => {
        try {
            const res = await fetch(`${API_BASE}/loans`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(loanData)
            });
            if (res.ok) {
                const newLoan = await res.json();
                setLoans([...loans, newLoan]);
            }
        } catch (error) {
            console.error('Error adding loan:', error);
        }
    };

    const updateLoan = async (id: string, data: Partial<Loan>) => {
        try {
            const loanToUpdate = loans.find(l => l.id === id);
            if (!loanToUpdate) return;

            const updated = { ...loanToUpdate, ...data };
            await fetch(`${API_BASE}/loans/${id}`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(updated)
            });
            setLoans(loans.map(l => l.id === id ? updated : l));
        } catch (error) {
            console.error('Error updating loan:', error);
        }
    };

    const deleteLoan = async (id: string) => {
        try {
            await fetch(`${API_BASE}/loans/${id}`, { method: 'DELETE' });
            setLoans(loans.filter(l => l.id !== id));
        } catch (error) {
            console.error('Error deleting loan:', error);
        }
    };

    const addLoanPayment = async (loanId: string, amount: number, paymentType: 'principal' | 'interest', date?: string) => {
        try {
            const res = await fetch(`${API_BASE}/loans/${loanId}/payments`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ amount, paymentType, date })
            });
            if (res.ok) {
                // Reload loans to get updated data
                const loansRes = await fetch(`${API_BASE}/loans`);
                if (loansRes.ok) setLoans(await loansRes.json());
            }
        } catch (error) {
            console.error('Error adding loan payment:', error);
        }
    };

    const updateLoanPayment = async (loanId: string, paymentId: string, amount: number, paymentType: 'principal' | 'interest', date?: string) => {
        try {
            await fetch(`${API_BASE}/loans/${loanId}/payments/${paymentId}`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ amount, paymentType, date })
            });
            // Reload loans
            const loansRes = await fetch(`${API_BASE}/loans`);
            if (loansRes.ok) setLoans(await loansRes.json());
        } catch (error) {
            console.error('Error updating loan payment:', error);
        }
    };

    const deleteLoanPayment = async (loanId: string, paymentId: string) => {
        try {
            await fetch(`${API_BASE}/loans/${loanId}/payments/${paymentId}`, { method: 'DELETE' });
            // Reload loans
            const loansRes = await fetch(`${API_BASE}/loans`);
            if (loansRes.ok) setLoans(await loansRes.json());
        } catch (error) {
            console.error('Error deleting loan payment:', error);
        }
    };

    // ==================== EXPENSES ====================
    const addExpense = async (expenseData: Omit<Expense, 'id'>): Promise<{ success: boolean; error?: string }> => {
        try {
            const res = await fetch(`${API_BASE}/expenses`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(expenseData)
            });
            const data = await res.json();
            if (!res.ok || data?.success === false) {
                return { success: false, error: data?.error || 'No se pudo registrar el gasto' };
            }
            setExpenses(prev => [data, ...prev]);
            return { success: true };
        } catch (error) {
            console.error('Error adding expense:', error);
            return { success: false, error: 'Error de conexión al registrar el gasto' };
        }
    };

    const updateExpense = async (id: string, data: Partial<Expense>): Promise<{ success: boolean; error?: string }> => {
        try {
            const existing = expenses.find(e => e.id === id);
            if (!existing) return { success: false, error: 'Gasto no encontrado' };
            const updated = { ...existing, ...data };

            const res = await fetch(`${API_BASE}/expenses/${id}`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(updated)
            });
            const resData = await res.json();
            if (!res.ok || resData?.success === false) {
                return { success: false, error: resData?.error || 'No se pudo actualizar el gasto' };
            }
            setExpenses(prev => prev.map(e => (e.id === id ? updated : e)));
            return { success: true };
        } catch (error) {
            console.error('Error updating expense:', error);
            return { success: false, error: 'Error de conexión al actualizar el gasto' };
        }
    };

    const deleteExpense = async (id: string): Promise<{ success: boolean; error?: string }> => {
        try {
            const res = await fetch(`${API_BASE}/expenses/${id}`, { method: 'DELETE' });
            const resData = await res.json();
            if (!res.ok || resData?.success === false) {
                return { success: false, error: resData?.error || 'No se pudo eliminar el gasto' };
            }
            setExpenses(prev => prev.filter(e => e.id !== id));
            return { success: true };
        } catch (error) {
            console.error('Error deleting expense:', error);
            return { success: false, error: 'Error de conexión al eliminar el gasto' };
        }
    };

    // ==================== MIGRATION ====================
    const migrateData = async () => {
        try {
            // Get data from localStorage
            const oldMembers = JSON.parse(localStorage.getItem('banquito_members') || '[]');
            const oldWeeklyPayments = JSON.parse(localStorage.getItem('banquito_weekly_payments') || '[]');
            const oldMonthlyFees = JSON.parse(localStorage.getItem('banquito_monthly_fees') || '[]');
            const oldActivities = JSON.parse(localStorage.getItem('banquito_activities') || '[]');
            const oldMemberActivities = JSON.parse(localStorage.getItem('banquito_member_activities') || '[]');
            const oldLoans = JSON.parse(localStorage.getItem('banquito_loans') || '[]');
            const oldUsers = JSON.parse(localStorage.getItem('banquito_users') || '[]');

            const res = await fetch(`${API_BASE}/migrate`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    members: oldMembers,
                    weeklyPayments: oldWeeklyPayments,
                    monthlyFees: oldMonthlyFees,
                    activities: oldActivities,
                    memberActivities: oldMemberActivities,
                    loans: oldLoans,
                    users: oldUsers
                })
            });

            if (res.ok) {
                console.log('Data migrated successfully!');
                // Reload all data
                await loadData();
            }
        } catch (error) {
            console.error('Migration error:', error);
        }
    };

    const importBackup = async (data: unknown): Promise<{ success: boolean; error?: string }> => {
        try {
            const res = await fetch(`${API_BASE}/admin/import`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(data)
            });

            const payload = await res.json().catch(() => null);
            if (res.ok && payload?.success !== false) {
                await loadData();
                return { success: true };
            }
            return {
                success: false,
                error: payload?.error || `Error del servidor (${res.status})`
            };
        } catch (error) {
            console.error('Import error:', error);
            return {
                success: false,
                error: error instanceof Error ? error.message : 'Error de conexión con el servidor'
            };
        }
    };

    return (
        <BanquitoContext.Provider value={{
            members, weeklyPayments, monthlyFees, activities, memberActivities, loans, expenses, isLoading,
            users, currentUser,
            login, logout, registerMember, addUser, updateUser, deleteUser,
            addMember, updateMember, deleteMember,
            recordWeeklyPayment, recordMonthlyFee,
            addActivity, updateActivity, deleteActivity, updateMemberActivity,
            addLoan, updateLoan, deleteLoan, addLoanPayment, updateLoanPayment, deleteLoanPayment,
            addExpense, updateExpense, deleteExpense,
            migrateData, importBackup
        }}>
            {children}
        </BanquitoContext.Provider>
    );
};

export const useBanquito = () => {
    const context = useContext(BanquitoContext);
    if (context === undefined) {
        throw new Error('useBanquito must be used within a BanquitoProvider');
    }
    return context;
};
