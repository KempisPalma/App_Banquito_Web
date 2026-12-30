import React, { useState, useMemo } from 'react';
import { useBanquito } from '../context/BanquitoContext';
import { Card } from '../components/ui/Card';
import { motion, AnimatePresence } from 'framer-motion';
import { Wallet, TrendingUp, Gift, Calendar, ChevronRight, X, Download, Receipt } from 'lucide-react';
import { MemberPaymentHistory } from '../components/MemberPaymentHistory';
import { printGeneralReport, printMemberReport } from '../utils/generalReportPrint';
import {
    calculatePendingActivitiesAmount,
    calculatePendingLoansAmount,
    calculatePrincipalOutstanding,
    formatSignedMoney,
    getYearFromDate,
    sameActionAlias
} from '../utils/financialCalculations';

const StatCard: React.FC<{ title: string; value: string; icon: any; color: string; subtitle?: string; badge?: React.ReactNode; children?: React.ReactNode }> = ({ title, value, icon: Icon, color, subtitle, badge, children }) => {
    const getStyle = (colorClass: string) => {
        switch (colorClass) {
            case 'bg-blue-500': return {
                gradient: 'from-blue-500 to-blue-600',
                shadow: 'shadow-blue-500/30',
                text: 'text-blue-600',
                bg: 'bg-blue-50',
                badge: 'bg-blue-50 text-blue-700 border-blue-200/80'
            };
            case 'bg-emerald-500': return {
                gradient: 'from-emerald-500 to-emerald-600',
                shadow: 'shadow-emerald-500/30',
                text: 'text-emerald-600',
                bg: 'bg-emerald-50',
                badge: 'bg-emerald-50 text-emerald-700 border-emerald-200/80'
            };
            case 'bg-purple-500': return {
                gradient: 'from-purple-500 to-purple-600',
                shadow: 'shadow-purple-500/30',
                text: 'text-purple-600',
                bg: 'bg-purple-50',
                badge: 'bg-purple-50 text-purple-700 border-purple-200/80'
            };
            case 'bg-rose-500': return {
                gradient: 'from-rose-500 to-rose-600',
                shadow: 'shadow-rose-500/30',
                text: 'text-rose-600',
                bg: 'bg-rose-50',
                badge: 'bg-rose-50 text-rose-700 border-rose-200/80'
            };
            default: return {
                gradient: 'from-slate-500 to-slate-600',
                shadow: 'shadow-slate-500/30',
                text: 'text-slate-600',
                bg: 'bg-slate-50',
                badge: 'bg-slate-50 text-slate-700 border-slate-200/80'
            };
        }
    };

    const style = getStyle(color);

    return (
        <Card padding="none" className="relative overflow-hidden group hover:-translate-y-0.5 transition-all duration-300 hover:shadow-xl border border-slate-100 h-full flex flex-col">
            <div className={`absolute -right-6 -top-6 w-24 h-24 rounded-full opacity-0 group-hover:opacity-5 transition-opacity duration-500 bg-gradient-to-br ${style.gradient}`} />

            <div className="relative z-10 p-4 pb-3.5 flex-1 flex flex-col">
                <div className="flex justify-between items-start gap-2 mb-3">
                    <div className={`w-10 h-10 rounded-xl bg-gradient-to-br ${style.gradient} flex items-center justify-center shadow-md ${style.shadow} group-hover:scale-105 transition-transform duration-300 shrink-0`}>
                        <Icon size={20} className="text-white" />
                    </div>
                    {badge && (
                        <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold border shadow-sm whitespace-nowrap ${style.badge}`}>
                            {badge}
                        </span>
                    )}
                </div>

                <div className="space-y-0.5">
                    <p className="text-xs text-slate-500 font-semibold">{title}</p>
                    <h3 className="text-2xl font-black text-slate-800 tracking-tight tabular-nums">{value}</h3>
                    {subtitle && (
                        <p className="text-[11px] text-slate-400 font-medium leading-snug">{subtitle}</p>
                    )}
                </div>
            </div>

            {children && (
                <div className={`relative z-10 mt-auto px-4 py-3 border-t border-slate-100 ${style.bg}`}>
                    {children}
                </div>
            )}
        </Card>
    );
};

const GeneralReport: React.FC = () => {
    const { members, weeklyPayments, monthlyFees, loans, activities, memberActivities, expenses } = useBanquito();
    const [selectedYear, setSelectedYear] = useState(new Date().getFullYear());
    const [selectedMemberId, setSelectedMemberId] = useState<string | null>(null);

    // --- CALCULATIONS ---

    // Helper: Get all "identities" (member + action)
    const allIdentities = useMemo(() => {
        return members.flatMap(m => {
            if (m.aliases && m.aliases.length > 0) {
                return m.aliases.map(alias => ({ member: m, actionAlias: alias }));
            }
            return [{ member: m, actionAlias: '' }];
        }) as { member: any; actionAlias: string }[];
    }, [members]);

    // 1. Savings per Identity (Weekly + Monthly Fees)
    const getIdentitySavings = (memberId: string, actionAlias?: string) => {
        const weekly = weeklyPayments
            .filter(p => p.memberId === memberId && p.year === selectedYear && sameActionAlias(p.actionAlias, actionAlias))
            .reduce((acc: number, curr: any) => acc + curr.amount, 0);

        const monthly = monthlyFees
            .filter(f => f.memberId === memberId && f.year === selectedYear && sameActionAlias(f.actionAlias, actionAlias))
            .reduce((acc: number, curr: any) => acc + curr.amount, 0);

        return { weekly, monthly, total: weekly + monthly };
    };

    // 2. Loan Calculations
    const loanStats = useMemo(() => {
        const yearLoans = loans; // Consider all loans for principal outstanding, or filter by year if needed. Usually outstanding is global.

        // Principal currently lent out (all unpaid loans)
        const principalOutstanding = calculatePrincipalOutstanding(yearLoans);

        // Interest collected this year (Profit)
        const interestCollected = yearLoans.reduce((total, loan) => {
            const interestPayments = loan.payments
                .filter(p => getYearFromDate(p.date) === selectedYear && p.paymentType === 'interest')
                .reduce((acc: number, curr: any) => acc + curr.amount, 0);
            return total + interestPayments;
        }, 0);

        // Total amount ever lent (Volume) and loan count in selected year
        const loansStartedInYear = yearLoans.filter(l => getYearFromDate(l.startDate) === selectedYear);
        const totalLentVolume = loansStartedInYear.reduce((acc: number, curr: any) => acc + curr.amount, 0);

        return { principalOutstanding, interestCollected, totalLentVolume, count: loansStartedInYear.length };
    }, [loans, selectedYear]);

    // 3. Activity Calculations
    const activityStats = useMemo(() => {
        const yearActivities = activities.filter(a => getYearFromDate(a.date) === selectedYear);

        let totalRevenue = 0;
        let totalInvestment = 0;
        let netNewInflow = 0;
        let unrecoveredInvestment = 0;

        yearActivities.forEach(activity => {
            const sales = memberActivities
                .filter(ma => ma.activityId === activity.id)
                .reduce((acc: number, curr: any) => acc + (curr.ticketsSold * activity.ticketPrice), 0);
            const investment = activity.investment || 0;
            totalRevenue += sales;
            totalInvestment += investment;
            const diff = sales - investment;
            if (diff >= 0) {
                netNewInflow += diff;
            } else {
                unrecoveredInvestment += -diff;
            }
        });

        const netProfit = totalRevenue - totalInvestment;

        return { totalRevenue, totalInvestment, netProfit, netNewInflow, unrecoveredInvestment, count: yearActivities.length };
    }, [activities, memberActivities, selectedYear]);

    // 3.5 Expense Calculations
    const expenseStats = useMemo(() => {
        const yearExpenses = expenses.filter(e => getYearFromDate(e.date) === selectedYear);

        const totalExpenses = yearExpenses.reduce((acc, e) => acc + e.amount, 0);
        return { totalExpenses, count: yearExpenses.length };
    }, [expenses, selectedYear]);

    // 4. Eligibility for Loan Profit Share (Per Action)
    // unused-vars: getIdentityLoanEligibility
    // const getIdentityLoanEligibility = (memberId: string, actionAlias?: string) => {
    // Loans taken by this specific action


    // Calculate Shares
    // Distribute loan interest, activity net profit, and operating expenses among all actions (identities)
    const loanSharePerIdentity = allIdentities.length > 0 ? loanStats.interestCollected / allIdentities.length : 0;

    const activitySharePerIdentity = allIdentities.length > 0 ? activityStats.netProfit / allIdentities.length : 0;
    const earnedActivitySharePerIdentity = allIdentities.length > 0 ? activityStats.netNewInflow / allIdentities.length : 0;

    const expenseSharePerIdentity = allIdentities.length > 0 ? expenseStats.totalExpenses / allIdentities.length : 0;

    // Compile Report Data
    const reportData = allIdentities.map(({ member, actionAlias }) => {
        const savings = getIdentitySavings(member.id, actionAlias);
        // Everyone is eligible for loan shares now
        const loanShare = loanSharePerIdentity;

        // Activity share can be negative if there's a loss, but usually we distribute profits. 
        // If netProfit is negative, share is negative (loss sharing) or zero depending on rules. 
        // Assuming simple division of net result.
        const activityShare = activitySharePerIdentity;

        const expenseShare = expenseSharePerIdentity;

        const totalReceive = savings.total + loanShare + activityShare - expenseShare;

        return {
            id: member.id, // Keep member ID for reference
            uniqueId: `${member.id}-${actionAlias || 'default'}`, // Unique ID for list
            name: member.name,
            actionAlias,
            savings,
            loanShare,
            activityShare,
            expenseShare,
            totalReceive,
            memberObj: member // Pass full member object for modal
        };
    });

    const grandTotalSavings = reportData.reduce((acc: number, curr: any) => acc + curr.savings.total, 0);


    // Let's stick to the user request: "dinero que se tiene y el que se deberia tener".
    // "Debería tener" (Total Assets) = Total Savings + Total Profits (Loan Interest + Activity Net Profit) - Operating Expenses
    // "Se tiene" (Cash/Liquidity) = Total Assets - Principal Outstanding.

    const totalGrossIncome = grandTotalSavings + loanStats.interestCollected + activityStats.netNewInflow;
    const totalAssets = grandTotalSavings + loanStats.interestCollected + activityStats.netProfit - expenseStats.totalExpenses;
    const cashOnHand = totalAssets - loanStats.principalOutstanding;

    const cashOutflowsParts = [
        loanStats.principalOutstanding > 0 ? `$${loanStats.principalOutstanding.toFixed(2)} prestado` : null,
        activityStats.unrecoveredInvestment > 0 ? `$${activityStats.unrecoveredInvestment.toFixed(2)} en actividades` : null,
        expenseStats.totalExpenses > 0 ? `$${expenseStats.totalExpenses.toFixed(2)} en gastos` : null,
    ].filter(Boolean);

    const pendingLoansAmount = useMemo(() => {
        return calculatePendingLoansAmount(loans);
    }, [loans]);

    const pendingActivitiesAmount = useMemo(() => {
        const yearActivities = activities.filter(a => getYearFromDate(a.date) === selectedYear);
        return calculatePendingActivitiesAmount(yearActivities, memberActivities);
    }, [activities, memberActivities, selectedYear]);

    const projectedTotal = cashOnHand + pendingLoansAmount + pendingActivitiesAmount;


    const selectedReportItem = selectedMemberId ? reportData.find(r => r.uniqueId === selectedMemberId) : null;

    // Dynamic Title for Printing
    React.useEffect(() => {
        const originalTitle = document.title;

        if (selectedReportItem) {
            const actionPart = selectedReportItem.actionAlias ? ` - ${selectedReportItem.actionAlias}` : '';
            document.title = `Reporte - ${selectedReportItem.name}${actionPart}`;
        }

        return () => {
            document.title = originalTitle;
        };
    }, [selectedReportItem]);

    return (
        <div className="space-y-8 max-w-[1600px] mx-auto">
            <div className="flex flex-col md:flex-row justify-between items-start md:items-end gap-6 pb-6 border-b border-slate-200/60">
                <div>
                    <h1 className="text-4xl font-bold text-slate-800 tracking-tight">Reporte General</h1>
                    <p className="text-slate-500 mt-2 text-lg">Resumen financiero y distribución de ganancias {selectedYear}.</p>
                </div>

                <div className="flex gap-4 items-center">
                    <div className="flex gap-4 items-center bg-white/80 backdrop-blur-sm p-2 rounded-2xl shadow-sm border border-slate-200/60">
                        <div className="relative group">
                            <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                                <Calendar className="h-4 w-4 text-slate-400 group-focus-within:text-indigo-500 transition-colors" />
                            </div>
                            <select
                                value={selectedYear}
                                onChange={(e) => setSelectedYear(Number(e.target.value))}
                                className="pl-10 pr-8 py-2.5 bg-transparent border-none rounded-xl focus:ring-2 focus:ring-indigo-500/20 text-slate-700 font-semibold cursor-pointer hover:bg-slate-50 transition-colors appearance-none"
                            >
                                {Array.from({ length: 7 }, (_, i) => new Date().getFullYear() - 2 + i).map(year => (
                                    <option key={year} value={year}>{year}</option>
                                ))}
                            </select>
                        </div>
                    </div>

                    <button
                        onClick={() =>
                            printGeneralReport({
                                year: selectedYear,
                                members,
                                weeklyPayments,
                                monthlyFees,
                                loans,
                                activities,
                                memberActivities,
                                expenses
                            })
                        }
                        className="flex items-center gap-2 px-4 py-2.5 bg-gradient-to-r from-slate-800 to-slate-900 text-white rounded-xl hover:from-slate-700 hover:to-slate-800 transition-all shadow-md hover:shadow-lg font-medium"
                    >
                        <Download size={18} />
                        Imprimir Reporte
                    </button>
                </div>
            </div>

            {/* Summary Cards */}
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
                <StatCard
                    title="Total Ingresado al Banquito"
                    value={`$${totalGrossIncome.toFixed(2)}`}
                    icon={Wallet}
                    color="bg-blue-500"
                    subtitle={`Aportes ($${grandTotalSavings.toFixed(2)}) + Int. préstamos ($${loanStats.interestCollected.toFixed(2)}) + Gan. act. ($${activityStats.netNewInflow.toFixed(2)})`}
                >
                    <div className="space-y-2 text-xs">
                        <div>
                            <div className="flex justify-between items-center gap-2">
                                <span className="text-slate-700 font-semibold">En Caja (Disponible)</span>
                                <span className="font-bold text-slate-900 tabular-nums whitespace-nowrap">${cashOnHand.toFixed(2)}</span>
                            </div>
                            {cashOutflowsParts.length > 0 && (
                                <p className="text-[10px] text-slate-500 mt-0.5 leading-snug">
                                    Salidas: {cashOutflowsParts.join(' · ')}
                                </p>
                            )}
                        </div>

                        <div className="pt-1.5 border-t border-slate-200/70 space-y-1">
                            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Pendiente por cobrar</p>
                            <div className="flex justify-between items-center gap-2">
                                <span className="text-slate-600">Préstamos (Cap.+Int.)</span>
                                <span className="font-bold text-slate-700 tabular-nums whitespace-nowrap">${pendingLoansAmount.toFixed(2)}</span>
                            </div>
                            <div className="flex justify-between items-center gap-2">
                                <span className="text-slate-600">Actividades</span>
                                <span className="font-bold text-slate-700 tabular-nums whitespace-nowrap">${pendingActivitiesAmount.toFixed(2)}</span>
                            </div>
                        </div>

                        <div className="pt-1.5 border-t border-dashed border-blue-200">
                            <div className="flex justify-between items-center gap-2">
                                <span className="text-blue-800 font-bold whitespace-nowrap">Total al Cobrar Todo:</span>
                                <span className="text-base font-black text-blue-600 tabular-nums whitespace-nowrap">${projectedTotal.toFixed(2)}</span>
                            </div>
                            <p className="text-[10px] text-blue-600/80 mt-0.5 text-right">
                                (Caja ${cashOnHand.toFixed(2)} + Por cobrar ${(pendingLoansAmount + pendingActivitiesAmount).toFixed(2)})
                            </p>
                        </div>
                    </div>
                </StatCard>

                <StatCard
                    title="Ganancias Préstamos"
                    value={`$${loanStats.interestCollected.toFixed(2)}`}
                    icon={TrendingUp}
                    color="bg-emerald-500"
                    badge={
                        <>
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                            {loanStats.count} {loanStats.count === 1 ? 'préstamo realizado' : 'préstamos realizados'}
                        </>
                    }
                    subtitle={`Ya cobrado · ${formatSignedMoney(loanSharePerIdentity)} por acción (${allIdentities.length} acciones)`}
                >
                    <div className="space-y-1.5 text-xs">
                        <div className="flex justify-between items-center gap-2">
                            <span className="text-emerald-700/80">Capital propio prestado</span>
                            <span className="font-bold text-emerald-700 tabular-nums whitespace-nowrap">${loanStats.principalOutstanding.toFixed(2)}</span>
                        </div>
                        <div className="flex justify-between items-center gap-2">
                            <span className="text-emerald-700/80">Interés / Mora por cobrar</span>
                            <span className="font-bold text-emerald-700 tabular-nums whitespace-nowrap">
                                +${Math.max(0, pendingLoansAmount - loanStats.principalOutstanding).toFixed(2)}
                            </span>
                        </div>
                        <div className="flex justify-between items-center gap-2 pt-1 border-t border-emerald-200/50">
                            <span className="text-emerald-700/80">Total prestado {selectedYear}</span>
                            <span className="font-bold text-emerald-700 tabular-nums whitespace-nowrap">${loanStats.totalLentVolume.toFixed(2)}</span>
                        </div>
                    </div>
                </StatCard>

                <StatCard
                    title="Ganancias Actividades"
                    value={`$${activityStats.netNewInflow.toFixed(2)}`}
                    icon={Gift}
                    color="bg-purple-500"
                    badge={
                        <>
                            <span className="w-1.5 h-1.5 rounded-full bg-purple-500" />
                            {activityStats.count} {activityStats.count === 1 ? 'actividad realizada' : 'actividades realizadas'}
                        </>
                    }
                    subtitle={`Ya cobrado · +$${earnedActivitySharePerIdentity.toFixed(2)} por acción (${allIdentities.length} acciones)`}
                >
                    <div className="space-y-1.5 text-xs">
                        <div className="flex justify-between items-center gap-2">
                            <span className="text-purple-700/80">Capital invertido actual</span>
                            <span className="font-bold text-purple-700 tabular-nums whitespace-nowrap">${activityStats.unrecoveredInvestment.toFixed(2)}</span>
                        </div>
                        <div className="flex justify-between items-center gap-2">
                            <span className="text-purple-700/80">Boletos por cobrar</span>
                            <span className="font-bold text-purple-700 tabular-nums whitespace-nowrap">${pendingActivitiesAmount.toFixed(2)}</span>
                        </div>
                        <div className="flex justify-between items-center gap-2">
                            <span className="text-purple-700/80">Ingresos Totales</span>
                            <span className="font-bold text-purple-700 tabular-nums whitespace-nowrap">${activityStats.totalRevenue.toFixed(2)}</span>
                        </div>
                        <div className="flex justify-between items-center gap-2 pt-1 border-t border-purple-200/50">
                            <span className="text-purple-700/80">Invertido acumulado {selectedYear}</span>
                            <span className="font-bold text-purple-700 tabular-nums whitespace-nowrap">${activityStats.totalInvestment.toFixed(2)}</span>
                        </div>
                    </div>
                </StatCard>

                <StatCard
                    title="Gastos del Banquito"
                    value={`-$${expenseStats.totalExpenses.toFixed(2)}`}
                    icon={Receipt}
                    color="bg-rose-500"
                    badge={
                        <>
                            <span className="w-1.5 h-1.5 rounded-full bg-rose-500" />
                            {expenseStats.count} {expenseStats.count === 1 ? 'gasto registrado' : 'gastos registrados'}
                        </>
                    }
                    subtitle={`-$${expenseSharePerIdentity.toFixed(2)} por acción (${allIdentities.length} acciones)`}
                >
                    <div className="space-y-1 text-xs">
                        <div className="flex justify-between items-center gap-2">
                            <span className="text-rose-700/80">Impacto en Caja ({selectedYear})</span>
                            <span className="font-bold text-rose-700 tabular-nums whitespace-nowrap">-${expenseStats.totalExpenses.toFixed(2)}</span>
                        </div>
                        <p className="text-[11px] text-rose-600/80 mt-1.5 pt-1.5 border-t border-rose-200/50 leading-snug">
                            Se divide en partes iguales entre todas las acciones.
                        </p>
                    </div>
                </StatCard>
            </div>

            {/* Step-by-Step Financial Summary */}
            <Card className="border border-slate-200/70 bg-white/80 backdrop-blur-sm">
                {(() => {
                    const loanNetCash = loanStats.interestCollected - loanStats.principalOutstanding;
                    return (
                        <>
                            <div className="flex flex-col md:flex-row md:items-center justify-between gap-2 mb-4">
                                <div>
                                    <h2 className="text-lg font-bold text-slate-800">Resumen del Cálculo {selectedYear} (Paso a Paso)</h2>
                                    <p className="text-xs text-slate-500">
                                        Movimientos reales en caja hoy ({allIdentities.length} {allIdentities.length === 1 ? 'acción registrada' : 'acciones registradas'}):
                                    </p>
                                </div>
                                <div className="flex flex-wrap items-center gap-2 self-start">
                                    <span className="text-xs font-semibold px-3 py-1 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-100">
                                        Total a Repartir (tabla): ${totalAssets.toFixed(2)}
                                    </span>
                                </div>
                            </div>
                            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 text-center">
                                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/70">
                                    <p className="text-[11px] font-semibold text-slate-500 uppercase">+ Aportes Socios</p>
                                    <p className="text-lg font-black text-slate-800 mt-0.5">${grandTotalSavings.toFixed(2)}</p>
                                </div>
                                <div className={`p-3 rounded-xl border ${loanNetCash < 0 ? 'bg-amber-50/70 border-amber-200/60' : 'bg-emerald-50/70 border-emerald-200/60'}`}>
                                    <p className={`text-[11px] font-semibold uppercase ${loanNetCash < 0 ? 'text-amber-700' : 'text-emerald-700'}`}>
                                        +/− Préstamos
                                    </p>
                                    <p className={`text-lg font-black mt-0.5 ${loanNetCash < 0 ? 'text-amber-700' : 'text-emerald-700'}`}>
                                        {formatSignedMoney(loanNetCash)}
                                    </p>
                                    {loanStats.principalOutstanding > 0 && (
                                        <p className={`text-[10px] mt-0.5 ${loanNetCash < 0 ? 'text-amber-600/90' : 'text-emerald-600/80'}`}>
                                            {loanStats.interestCollected > 0
                                                ? `+$${loanStats.interestCollected.toFixed(2)} int. · -$${loanStats.principalOutstanding.toFixed(2)} prestado`
                                                : 'Capital en calle'}
                                        </p>
                                    )}
                                </div>
                                <div className="p-3 rounded-xl bg-purple-50/70 border border-purple-200/60">
                                    <p className="text-[11px] font-semibold text-purple-700 uppercase">+/− Actividades</p>
                                    <p className="text-lg font-black text-purple-700 mt-0.5">{formatSignedMoney(activityStats.netProfit)}</p>
                                    {activityStats.netProfit < 0 && (
                                        <p className="text-[10px] text-purple-600/80 mt-0.5">Inv. por recuperar</p>
                                    )}
                                </div>
                                <div className="p-3 rounded-xl bg-rose-50/70 border border-rose-200/60">
                                    <p className="text-[11px] font-semibold text-rose-700 uppercase">− Gastos Banquito</p>
                                    <p className="text-lg font-black text-rose-700 mt-0.5">-${expenseStats.totalExpenses.toFixed(2)}</p>
                                </div>
                                <div className="p-3 rounded-xl bg-blue-50 border border-blue-200 col-span-2 sm:col-span-1">
                                    <p className="text-[11px] font-semibold text-blue-800 uppercase">= En Caja (Hoy)</p>
                                    <p className="text-lg font-black text-blue-700 mt-0.5">${cashOnHand.toFixed(2)}</p>
                                </div>
                            </div>
                        </>
                    );
                })()}
            </Card>

            {/* Main Table */}
            <Card className="overflow-hidden border border-slate-200/60 shadow-xl shadow-slate-200/40 bg-white/50 backdrop-blur-xl rounded-3xl" padding="none">
                <div className="px-6 py-4 border-b border-slate-200/60 bg-white/60 flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                    <h3 className="font-bold text-slate-800 text-base">Distribución por Socio / Acción</h3>
                    <p className="text-xs text-slate-500">
                        Fórmula: Ahorro + Préstamos ({formatSignedMoney(loanSharePerIdentity)}) + Actividades ({formatSignedMoney(activitySharePerIdentity)}) − Gastos (${expenseSharePerIdentity.toFixed(2)})
                    </p>
                </div>
                <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                        <thead>
                            <tr className="bg-slate-50/80 border-b border-slate-200/60">
                                <th className="px-6 py-5 text-slate-500 font-medium text-xs uppercase tracking-wider">Socio / Acción</th>
                                <th className="px-6 py-5 text-right text-slate-500 font-medium text-xs uppercase tracking-wider">Ahorro Total</th>
                                <th className="px-6 py-5 text-right text-emerald-600 font-medium text-xs uppercase tracking-wider bg-emerald-50/30">Part. Préstamos</th>
                                <th className="px-6 py-5 text-right text-purple-600 font-medium text-xs uppercase tracking-wider bg-purple-50/30">Part. Actividades</th>
                                <th className="px-6 py-5 text-right text-rose-600 font-medium text-xs uppercase tracking-wider bg-rose-50/30">Gastos</th>
                                <th className="px-6 py-5 text-right text-slate-800 font-bold text-xs uppercase tracking-wider bg-slate-100/50">Total a Recibir</th>
                                <th className="px-6 py-5 text-center text-slate-500 font-medium text-xs uppercase tracking-wider">Detalle</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                            {reportData.map((data, index) => (
                                <motion.tr
                                    key={data.uniqueId}
                                    initial={{ opacity: 0, y: 10 }}
                                    animate={{ opacity: 1, y: 0 }}
                                    transition={{ delay: index * 0.05 }}
                                    className="group hover:bg-slate-50/80 transition-colors cursor-pointer"
                                    onClick={() => setSelectedMemberId(data.uniqueId)}
                                >
                                    <td className="px-6 py-4">
                                        <div className="flex items-center gap-3">
                                            <div className="w-8 h-8 rounded-full bg-gradient-to-br from-slate-200 to-slate-300 flex items-center justify-center text-slate-600 font-bold text-xs">
                                                {data.name.charAt(0)}
                                            </div>
                                            <div>
                                                <div className="font-semibold text-slate-700">{data.name}</div>
                                                {data.actionAlias && (
                                                    <div className="text-xs text-purple-600 font-medium bg-purple-50 px-2 py-0.5 rounded-full inline-block mt-0.5">
                                                        {data.actionAlias}
                                                    </div>
                                                )}
                                            </div>
                                        </div>
                                    </td>
                                    <td className="px-6 py-4 text-right font-medium text-slate-600">
                                        <div>${data.savings.total.toFixed(2)}</div>
                                        <div className="text-[11px] text-slate-400 whitespace-nowrap">
                                            Sem: ${data.savings.weekly.toFixed(2)} · Rifa: ${data.savings.monthly.toFixed(2)}
                                        </div>
                                    </td>
                                    <td className="px-6 py-4 text-right font-medium text-emerald-600 bg-emerald-50/10 group-hover:bg-emerald-50/30 transition-colors">
                                        ${data.loanShare.toFixed(2)}
                                    </td>
                                    <td className="px-6 py-4 text-right font-medium text-purple-600 bg-purple-50/10 group-hover:bg-purple-50/30 transition-colors">
                                        ${data.activityShare.toFixed(2)}
                                    </td>
                                    <td className="px-6 py-4 text-right font-medium text-rose-600 bg-rose-50/10 group-hover:bg-rose-50/30 transition-colors">
                                        -${data.expenseShare.toFixed(2)}
                                    </td>
                                    <td className="px-6 py-4 text-right font-bold text-slate-800 bg-slate-50/30 group-hover:bg-slate-100/50 text-lg">
                                        ${data.totalReceive.toFixed(2)}
                                    </td>
                                    <td className="px-6 py-4 text-center">
                                        <button className="p-2 rounded-full hover:bg-slate-200 text-slate-400 hover:text-slate-600 transition-colors">
                                            <ChevronRight size={18} />
                                        </button>
                                    </td>
                                </motion.tr>
                            ))}
                        </tbody>
                        <tfoot>
                            <tr className="bg-slate-100/90 border-t-2 border-slate-200 font-bold text-slate-800">
                                <td className="px-6 py-4 text-xs uppercase tracking-wider">
                                    TOTAL GENERAL ({allIdentities.length} acciones)
                                </td>
                                <td className="px-6 py-4 text-right">
                                    ${grandTotalSavings.toFixed(2)}
                                </td>
                                <td className="px-6 py-4 text-right text-emerald-700 bg-emerald-50/40">
                                    +${loanStats.interestCollected.toFixed(2)}
                                </td>
                                <td className="px-6 py-4 text-right text-purple-700 bg-purple-50/40">
                                    +${activityStats.netProfit.toFixed(2)}
                                </td>
                                <td className="px-6 py-4 text-right text-rose-700 bg-rose-50/40">
                                    -${expenseStats.totalExpenses.toFixed(2)}
                                </td>
                                <td className="px-6 py-4 text-right text-lg text-slate-900 bg-slate-200/50">
                                    ${totalAssets.toFixed(2)}
                                </td>
                                <td className="px-6 py-4" />
                            </tr>
                        </tfoot>
                    </table>
                </div>
            </Card>

            {/* Member Detail Modal */}
            <AnimatePresence>
                {selectedMemberId && selectedReportItem && (
                    <>
                        <motion.div
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                            onClick={() => setSelectedMemberId(null)}
                            className="fixed inset-0 bg-slate-900/20 backdrop-blur-sm z-50"
                        />
                        <motion.div
                            initial={{ opacity: 0, scale: 0.95, y: 20 }}
                            animate={{ opacity: 1, scale: 1, y: 0 }}
                            exit={{ opacity: 0, scale: 0.95, y: 20 }}
                            className="fixed inset-0 z-50 flex items-center justify-center p-4 pointer-events-none"
                        >
                            <div className="print-report bg-white rounded-3xl shadow-2xl w-full max-w-3xl overflow-hidden pointer-events-auto flex flex-col max-h-[90vh]">
                                <div className="p-6 border-b border-slate-100 bg-slate-50 flex justify-between items-center">
                                    <div className="flex items-center gap-4">
                                        <div className="w-12 h-12 rounded-full bg-gradient-to-br from-indigo-500 to-purple-500 flex items-center justify-center text-white font-bold text-xl shadow-lg shadow-indigo-500/30">
                                            {selectedReportItem.name.charAt(0)}
                                        </div>
                                        <div>
                                            <h2 className="text-2xl font-bold text-slate-900">{selectedReportItem.name}</h2>
                                            <p className="text-slate-500">Detalle de Fin de Año {selectedYear}</p>
                                        </div>
                                    </div>
                                    <button
                                        onClick={() => setSelectedMemberId(null)}
                                        className="p-2 rounded-full hover:bg-slate-200 text-slate-400 transition-colors"
                                    >
                                        <X size={24} />
                                    </button>
                                </div>

                                <div className="p-5 sm:p-8 overflow-y-auto overflow-x-hidden space-y-6 sm:space-y-8 [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden">
                                    {/* Total Big Number */}
                                    <div className="text-center">
                                        <p className="text-slate-500 font-medium mb-1">Total a Recibir</p>
                                        <h3 className="text-5xl font-black text-slate-900 tracking-tight">
                                            ${selectedReportItem.totalReceive.toFixed(2)}
                                        </h3>
                                        <p className="text-xs text-slate-500 mt-2">
                                            Ahorro (${selectedReportItem.savings.total.toFixed(2)}) + Préstamos (${selectedReportItem.loanShare.toFixed(2)}) + Actividades (${selectedReportItem.activityShare.toFixed(2)}) − Gastos (${selectedReportItem.expenseShare.toFixed(2)})
                                        </p>
                                    </div>

                                    {/* Detailed Payment History Table */}
                                    <MemberPaymentHistory
                                        member={selectedReportItem.memberObj}
                                        year={selectedYear}
                                        weeklyPayments={weeklyPayments}
                                        monthlyFees={monthlyFees}
                                        initialAction={selectedReportItem.actionAlias}
                                        onActionChange={(action) => setSelectedMemberId(`${selectedReportItem.id}-${action}`)}
                                        reportData={reportData}
                                    />
                                </div>

                                <div className="p-6 border-t border-slate-100 bg-slate-50 flex justify-end">
                                    <button
                                        onClick={() =>
                                            printMemberReport({
                                                year: selectedYear,
                                                member: selectedReportItem.memberObj,
                                                actionAlias: selectedReportItem.actionAlias,
                                                weeklyPayments,
                                                monthlyFees,
                                                loanShare: selectedReportItem.loanShare,
                                                activityShare: selectedReportItem.activityShare,
                                                expenseShare: selectedReportItem.expenseShare,
                                                totalReceive: selectedReportItem.totalReceive,
                                            })
                                        }
                                        className="flex items-center gap-2 px-4 py-2 bg-slate-900 text-white rounded-xl hover:bg-slate-800 transition-colors font-medium"
                                    >
                                        <Download size={18} />
                                        Imprimir Reporte
                                    </button>
                                </div>
                            </div>
                        </motion.div>
                    </>
                )}
            </AnimatePresence>
        </div>
    );
};

export default GeneralReport;
