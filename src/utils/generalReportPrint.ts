import type { Member, WeeklyPayment, MonthlyFee, Loan, Activity, MemberActivity, Expense } from '../types';

export interface GeneralReportPrintInput {
    year: number;
    members: Member[];
    weeklyPayments: WeeklyPayment[];
    monthlyFees: MonthlyFee[];
    loans: Loan[];
    activities: Activity[];
    memberActivities: MemberActivity[];
    expenses: Expense[];
}

const MONTHS_SHORT = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
const MONTHS_FULL = [
    'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
    'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'
];

export interface MemberReportPrintInput {
    year: number;
    member: Member;
    actionAlias?: string;
    weeklyPayments: WeeklyPayment[];
    monthlyFees: MonthlyFee[];
    loanShare: number;
    activityShare: number;
    expenseShare: number;
    totalReceive: number;
}

const escapeHtml = (value: unknown): string => {
    const str = value === null || value === undefined ? '' : String(value);
    return str
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
};

const formatMoney = (amount: number): string => {
    const safe = Number.isFinite(amount) ? amount : 0;
    return `$${safe.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
};

const formatCompactNumber = (amount: number): string => {
    if (!Number.isFinite(amount) || amount === 0) return '-';
    return Number.isInteger(amount) ? String(amount) : amount.toFixed(2);
};

const isUtcMidnight = (dateStr: string): boolean =>
    /^\d{4}-\d{2}-\d{2}$/.test(dateStr) || /T00:00:00(\.0+)?(Z|\+00:00)?$/i.test(dateStr);

const getYearFromDate = (dateStr?: string): number | null => {
    if (!dateStr) return null;
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return null;
    return isUtcMidnight(dateStr) ? d.getUTCFullYear() : d.getFullYear();
};

const formatDate = (dateStr?: string): string => {
    if (!dateStr) return '-';
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return '-';
    if (isUtcMidnight(dateStr)) {
        const dd = String(d.getUTCDate()).padStart(2, '0');
        const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
        const yyyy = d.getUTCFullYear();
        return `${dd}/${mm}/${yyyy}`;
    }
    const dd = String(d.getDate()).padStart(2, '0');
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const yyyy = d.getFullYear();
    return `${dd}/${mm}/${yyyy}`;
};

const sameAlias = (a?: string | null, b?: string | null): boolean => (a || '') === (b || '');

export const buildGeneralReportHtml = ({
    year,
    members,
    weeklyPayments,
    monthlyFees,
    loans,
    activities,
    memberActivities,
    expenses
}: GeneralReportPrintInput): string => {
    const generatedAt = new Date();
    const generatedDateStr = `${formatDate(generatedAt.toISOString())} ${String(generatedAt.getHours()).padStart(2, '0')}:${String(generatedAt.getMinutes()).padStart(2, '0')}`;

    const identities = members.flatMap(member => {
        if (member.aliases && member.aliases.length > 0) {
            return member.aliases.map(alias => ({
                member,
                actionAlias: alias,
                label: member.aliases && member.aliases.length > 1 ? `${member.name} (${alias})` : member.name,
                shortLabel: member.aliases && member.aliases.length > 1 ? `${member.name} · ${alias}` : member.name
            }));
        }
        return [{
            member,
            actionAlias: '',
            label: member.name,
            shortLabel: member.name
        }];
    });

    const totalActions = identities.length;

    const yearWeeklyPayments = weeklyPayments.filter(p => p.year === year);
    const yearMonthlyFees = monthlyFees.filter(f => f.year === year);

    const totalWeekly = yearWeeklyPayments.reduce((acc, p) => acc + p.amount, 0);
    const totalMonthly = yearMonthlyFees.reduce((acc, f) => acc + f.amount, 0);
    const grandTotalSavings = totalWeekly + totalMonthly;

    // Loans breakdown
    const yearLoans = loans.filter(l => {
        const startYr = getYearFromDate(l.startDate);
        const hasPaymentInYear = l.payments.some(p => getYearFromDate(p.date) === year);
        return startYr === year || hasPaymentInYear || l.status !== 'paid';
    }).slice().sort((a, b) => new Date(a.startDate).getTime() - new Date(b.startDate).getTime());

    const totalLentVolume = loans
        .filter(l => getYearFromDate(l.startDate) === year)
        .reduce((acc, l) => acc + l.amount, 0);

    const principalOutstanding = loans
        .filter(l => l.status === 'active')
        .reduce((total, loan) => {
            const principalPaid = loan.payments
                .filter(p => p.paymentType === 'principal')
                .reduce((acc, p) => acc + p.amount, 0);
            return total + Math.max(0, loan.amount - principalPaid);
        }, 0);

    let interestFromMembers = 0;
    let interestFromExternal = 0;
    loans.forEach(loan => {
        const interestInYear = loan.payments
            .filter(p => getYearFromDate(p.date) === year && p.paymentType === 'interest')
            .reduce((acc, p) => acc + p.amount, 0);
        if (loan.borrowerType === 'member') {
            interestFromMembers += interestInYear;
        } else {
            interestFromExternal += interestInYear;
        }
    });
    const totalInterestCollected = interestFromMembers + interestFromExternal;

    const pendingLoansAmount = loans
        .filter(l => l.status === 'active' || l.status === 'overdue')
        .reduce((acc, loan) => {
            const totalPaid = loan.payments.reduce((sum, p) => sum + p.amount, 0);
            const totalDue = loan.amount + loan.amount * (loan.interestRate / 100);
            return acc + Math.max(0, totalDue - totalPaid);
        }, 0);

    // Activities breakdown
    const yearActivities = activities
        .filter(a => getYearFromDate(a.date) === year)
        .slice()
        .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());

    const activitySummaries = yearActivities.map(activity => {
        const records = memberActivities.filter(ma => ma.activityId === activity.id);
        const ticketsSold = records.reduce((acc, r) => acc + r.ticketsSold, 0);
        const ticketsReturned = records.reduce((acc, r) => acc + r.ticketsReturned, 0);
        const revenue = ticketsSold * activity.ticketPrice;
        const investment = activity.investment || 0;
        const netProfit = revenue - investment;
        const expectedRevenue = records.length * activity.ticketPrice * activity.totalTicketsPerMember;
        const pendingAmount = records.reduce((acc, r) => {
            const expected = activity.ticketPrice * activity.totalTicketsPerMember;
            const paid = r.ticketsSold * activity.ticketPrice;
            return acc + Math.max(0, expected - paid);
        }, 0);
        const isCompleted = records.length > 0 && records.every(r => (r.ticketsSold + r.ticketsReturned) >= activity.totalTicketsPerMember);
        const isFuture = new Date(activity.date).getTime() > generatedAt.getTime();
        const statusLabel = isCompleted ? 'Completada' : isFuture ? 'Programada' : 'En curso';

        return {
            activity,
            records,
            ticketsSold,
            ticketsReturned,
            revenue,
            investment,
            netProfit,
            expectedRevenue,
            pendingAmount,
            perActionShare: totalActions > 0 ? netProfit / totalActions : 0,
            statusLabel
        };
    });

    const totalActivityRevenue = activitySummaries.reduce((acc, a) => acc + a.revenue, 0);
    const totalActivityInvestment = activitySummaries.reduce((acc, a) => acc + a.investment, 0);
    const totalActivityNetProfit = totalActivityRevenue - totalActivityInvestment;
    const pendingActivitiesAmount = activitySummaries.reduce((acc, a) => acc + a.pendingAmount, 0);

    // Expenses breakdown
    const yearExpenses = expenses
        .filter(e => getYearFromDate(e.date) === year)
        .slice()
        .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
    const totalExpenses = yearExpenses.reduce((acc, e) => acc + e.amount, 0);

    const loanSharePerAction = totalActions > 0 ? totalInterestCollected / totalActions : 0;
    const activitySharePerAction = totalActions > 0 ? totalActivityNetProfit / totalActions : 0;
    const expenseSharePerAction = totalActions > 0 ? totalExpenses / totalActions : 0;

    const totalAssets = grandTotalSavings + totalInterestCollected + totalActivityNetProfit - totalExpenses;
    const cashOnHand = totalAssets - principalOutstanding;
    const projectedTotal = cashOnHand + pendingLoansAmount + pendingActivitiesAmount;

    // Per-identity distribution
    const distributionRows = identities.map(identity => {
        const mWeekly = yearWeeklyPayments.filter(
            p => p.memberId === identity.member.id && sameAlias(p.actionAlias, identity.actionAlias)
        );
        const mMonthly = yearMonthlyFees.filter(
            f => f.memberId === identity.member.id && sameAlias(f.actionAlias, identity.actionAlias)
        );
        const weeklySum = mWeekly.reduce((acc, p) => acc + p.amount, 0);
        const monthlySum = mMonthly.reduce((acc, f) => acc + f.amount, 0);
        const savingsTotal = weeklySum + monthlySum;
        const totalReceive = savingsTotal + loanSharePerAction + activitySharePerAction - expenseSharePerAction;

        const monthlyTotals = Array.from({ length: 12 }, (_, mIdx) => {
            const w = mWeekly.filter(p => p.month === mIdx).reduce((acc, p) => acc + p.amount, 0);
            const f = mMonthly.filter(x => x.month === mIdx).reduce((acc, x) => acc + x.amount, 0);
            return w + f;
        });

        return {
            identity,
            mWeekly,
            mMonthly,
            weeklySum,
            monthlySum,
            savingsTotal,
            loanShare: loanSharePerAction,
            activityShare: activitySharePerAction,
            expenseShare: expenseSharePerAction,
            totalReceive,
            monthlyTotals
        };
    });

    // Borrower summary
    const borrowerMap = new Map<string, {
        name: string;
        type: 'Socio' | 'Externo';
        count: number;
        totalLent: number;
        principalPaid: number;
        interestCollected: number;
    }>();

    yearLoans.forEach(loan => {
        const member = loan.borrowerType === 'member' ? members.find(m => m.id === loan.memberId) : null;
        const rawName = loan.borrowerType === 'member'
            ? (member?.name || 'Socio Desconocido')
            : (loan.clientName || 'Cliente Externo');
        const cleanName = rawName.trim();
        const key = `${loan.borrowerType}:${cleanName.toLowerCase()}`;

        const principalPaid = loan.payments
            .filter(p => p.paymentType === 'principal')
            .reduce((acc, p) => acc + p.amount, 0);
        const interestPaid = loan.payments
            .filter(p => getYearFromDate(p.date) === year && p.paymentType === 'interest')
            .reduce((acc, p) => acc + p.amount, 0);

        const existing = borrowerMap.get(key);
        if (existing) {
            existing.count += 1;
            existing.totalLent += loan.amount;
            existing.principalPaid += principalPaid;
            existing.interestCollected += interestPaid;
        } else {
            borrowerMap.set(key, {
                name: cleanName,
                type: loan.borrowerType === 'member' ? 'Socio' : 'Externo',
                count: 1,
                totalLent: loan.amount,
                principalPaid,
                interestCollected: interestPaid
            });
        }
    });

    const borrowerSummaries = Array.from(borrowerMap.values()).sort(
        (a, b) => b.interestCollected - a.interestCollected || b.totalLent - a.totalLent
    );

    // Automatic audit observations
    const observations: string[] = [];

    const maxActiveMonths = distributionRows.reduce((max, row) => {
        const activeMonths = row.monthlyTotals.filter(t => t > 0).length;
        return Math.max(max, activeMonths);
    }, 0);

    distributionRows.forEach(row => {
        const irregularWeeks = row.mWeekly.filter(p => p.amount > 0 && p.amount !== 7);
        const zeroWeeks = row.mWeekly.filter(p => p.amount === 0);
        const activeMonthIndices = Array.from(new Set([
            ...row.mWeekly.filter(p => p.amount > 0).map(p => p.month),
            ...row.mMonthly.filter(f => f.amount > 0).map(f => f.month)
        ])).sort((a, b) => a - b);

        const missingFeeMonths = activeMonthIndices.filter(mIdx => {
            const fee = row.mMonthly.find(f => f.month === mIdx);
            return !fee || fee.amount <= 0;
        });

        const parts: string[] = [];
        if (irregularWeeks.length > 0) {
            const details = irregularWeeks
                .map(p => `${MONTHS_SHORT[p.month]} S${p.week} (${formatMoney(p.amount)})`)
                .join(', ');
            parts.push(`aportes semanales distintos de $7: ${details}`);
        }
        if (zeroWeeks.length > 0) {
            parts.push(`${zeroWeeks.length} semana(s) registradas en $0`);
        }
        if (missingFeeMonths.length > 0) {
            parts.push(`cuota mensual faltante o en $0 en ${missingFeeMonths.map(m => MONTHS_SHORT[m]).join(', ')}`);
        }
        if (maxActiveMonths > 0 && activeMonthIndices.length < maxActiveMonths) {
            parts.push(`registra pagos en ${activeMonthIndices.length} de ${maxActiveMonths} meses del ciclo`);
        }

        if (parts.length > 0) {
            observations.push(`<strong>${escapeHtml(row.identity.label)}:</strong> ${parts.join('; ')}.`);
        }
    });

    activitySummaries.forEach(summary => {
        const missingOrPartial = summary.records.filter(
            r => (r.ticketsSold + r.ticketsReturned) < summary.activity.totalTicketsPerMember
        );
        if (missingOrPartial.length > 0) {
            const names = missingOrPartial.map(r => {
                const m = members.find(x => x.id === r.memberId);
                const pending = summary.activity.totalTicketsPerMember - r.ticketsSold - r.ticketsReturned;
                return `${escapeHtml(m?.name || 'Socio')} (${pending} boletos sin reportar)`;
            }).join(', ');
            observations.push(`<strong>${escapeHtml(summary.activity.name)} (${formatDate(summary.activity.date)}):</strong> ${names}.`);
        }
    });

    const unpaidLoans = loans.filter(l => l.status !== 'paid');
    if (unpaidLoans.length > 0) {
        observations.push(`<strong>Préstamos pendientes:</strong> existen ${unpaidLoans.length} préstamo(s) sin cancelar por un saldo estimado de ${formatMoney(pendingLoansAmount)}.`);
    }

    const totalSumReceive = distributionRows.reduce((acc, r) => acc + r.totalReceive, 0);
    const roundingDiff = Math.abs(totalAssets - totalSumReceive);
    if (roundingDiff >= 0.005) {
        observations.push(`<strong>Redondeo:</strong> puede existir una diferencia mínima de centavos (${formatMoney(roundingDiff)}) al dividir ganancias entre ${totalActions} acciones.`);
    }

    // HTML fragments
    const distributionBodyHtml = distributionRows.map(row => `
        <tr>
            <td>
                <div class="font-semibold">${escapeHtml(row.identity.member.name)}</div>
                ${row.identity.actionAlias ? `<span class="badge badge-purple">${escapeHtml(row.identity.actionAlias)}</span>` : ''}
            </td>
            <td class="num">${formatMoney(row.weeklySum)}</td>
            <td class="num">${formatMoney(row.monthlySum)}</td>
            <td class="num font-semibold">${formatMoney(row.savingsTotal)}</td>
            <td class="num text-emerald">${formatMoney(row.loanShare)}</td>
            <td class="num text-purple">${formatMoney(row.activityShare)}</td>
            <td class="num text-rose">-${formatMoney(row.expenseShare)}</td>
            <td class="num font-bold highlight-cell">${formatMoney(row.totalReceive)}</td>
        </tr>
    `).join('');

    const expensesRowsHtml = yearExpenses.length === 0
        ? `<tr><td colspan="5" class="empty">No hay gastos operativos registrados en ${year}.</td></tr>`
        : yearExpenses.map(e => `
            <tr>
                <td>${formatDate(e.date)}</td>
                <td class="font-semibold">${escapeHtml(e.description)}</td>
                <td>${escapeHtml(e.category || 'General')}</td>
                <td class="muted">${escapeHtml(e.notes || '-')}</td>
                <td class="num text-rose font-semibold">-${formatMoney(e.amount)}</td>
            </tr>
        `).join('');

    const directoryBodyHtml = members.map(m => `
        <tr>
            <td class="font-semibold">${escapeHtml(m.name)}</td>
            <td>${escapeHtml(m.cedula || '-')}</td>
            <td>${escapeHtml(m.phone || '-')}</td>
            <td>${escapeHtml((m.aliases && m.aliases.length > 0) ? m.aliases.join(', ') : '1 acción')}</td>
            <td>${formatDate(m.joinedDate)}</td>
            <td>
                <span class="badge ${m.active ? 'badge-emerald' : 'badge-slate'}">
                    ${m.active ? 'Activo' : 'Inactivo'}
                </span>
            </td>
        </tr>
    `).join('');

    const loansListHtml = yearLoans.length === 0
        ? `<tr><td colspan="10" class="empty">No hay préstamos registrados para el año ${year}.</td></tr>`
        : yearLoans.map(loan => {
            const member = loan.borrowerType === 'member' ? members.find(m => m.id === loan.memberId) : null;
            const borrowerName = loan.borrowerType === 'member'
                ? (member?.name || 'Socio Desconocido')
                : (loan.clientName || 'Externo').trim();
            const principalPaid = loan.payments.filter(p => p.paymentType === 'principal').reduce((a, b) => a + b.amount, 0);
            const interestPaid = loan.payments.filter(p => p.paymentType === 'interest').reduce((a, b) => a + b.amount, 0);
            const totalDue = loan.amount + loan.amount * (loan.interestRate / 100);
            const remaining = loan.status === 'paid' ? 0 : Math.max(0, totalDue - (principalPaid + interestPaid));
            const sortedPayments = loan.payments.slice().sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
            const lastPayDate = sortedPayments[0]?.date || loan.lastPaymentDate;

            const statusBadge = loan.status === 'paid'
                ? '<span class="badge badge-emerald">Pagado</span>'
                : loan.status === 'overdue'
                    ? '<span class="badge badge-red">Vencido</span>'
                    : '<span class="badge badge-amber">Activo</span>';

            return `
                <tr>
                    <td>${formatDate(loan.startDate)}</td>
                    <td class="font-semibold">${escapeHtml(borrowerName)}</td>
                    <td>${loan.borrowerType === 'member' ? 'Socio' : 'Externo'}</td>
                    <td class="num">${formatMoney(loan.amount)}</td>
                    <td class="center">${loan.interestRate}%</td>
                    <td class="num">${formatMoney(principalPaid)}</td>
                    <td class="num text-emerald font-semibold">${formatMoney(interestPaid)}</td>
                    <td class="num">${formatMoney(remaining)}</td>
                    <td>${formatDate(lastPayDate)}</td>
                    <td class="center">${statusBadge}</td>
                </tr>
            `;
        }).join('');

    const totalLoansPrincipalPaid = yearLoans.reduce((acc, l) =>
        acc + l.payments.filter(p => p.paymentType === 'principal').reduce((s, p) => s + p.amount, 0), 0);
    const totalLoansInterestAllTime = yearLoans.reduce((acc, l) =>
        acc + l.payments.filter(p => p.paymentType === 'interest').reduce((s, p) => s + p.amount, 0), 0);
    const totalLoansAmount = yearLoans.reduce((acc, l) => acc + l.amount, 0);

    const borrowerSummaryHtml = borrowerSummaries.length === 0
        ? `<tr><td colspan="6" class="empty">Sin datos de prestatarios.</td></tr>`
        : borrowerSummaries.map(b => `
            <tr>
                <td class="font-semibold">${escapeHtml(b.name)}</td>
                <td>${b.type}</td>
                <td class="center">${b.count}</td>
                <td class="num">${formatMoney(b.totalLent)}</td>
                <td class="num">${formatMoney(b.principalPaid)}</td>
                <td class="num text-emerald font-semibold">${formatMoney(b.interestCollected)}</td>
            </tr>
        `).join('');

    const loanPaymentDetailsHtml = yearLoans.map(loan => {
        const member = loan.borrowerType === 'member' ? members.find(m => m.id === loan.memberId) : null;
        const borrowerName = loan.borrowerType === 'member'
            ? (member?.name || 'Socio Desconocido')
            : (loan.clientName || 'Externo').trim();
        const paymentsSorted = loan.payments.slice().sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
        const capPaid = paymentsSorted.filter(p => p.paymentType === 'principal').reduce((a, b) => a + b.amount, 0);
        const intPaid = paymentsSorted.filter(p => p.paymentType === 'interest').reduce((a, b) => a + b.amount, 0);

        return `
            <div class="subcard avoid-break">
                <div class="subcard-header">
                    <span><strong>${escapeHtml(borrowerName)}</strong> — ${formatMoney(loan.amount)} al ${loan.interestRate}%</span>
                    <span class="muted">${formatDate(loan.startDate)} al ${formatDate(loan.endDate)} (${loan.status === 'paid' ? 'Pagado' : 'Activo'})</span>
                </div>
                <table class="compact-table">
                    <thead>
                        <tr>
                            <th>Fecha de abono</th>
                            <th>Tipo</th>
                            <th class="num">Monto</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${paymentsSorted.length === 0
                            ? '<tr><td colspan="3" class="empty">Sin abonos registrados.</td></tr>'
                            : paymentsSorted.map(p => `
                                <tr>
                                    <td>${formatDate(p.date)}</td>
                                    <td>${p.paymentType === 'principal' ? 'Capital' : 'Interés'}</td>
                                    <td class="num">${formatMoney(p.amount)}</td>
                                </tr>
                            `).join('')
                        }
                    </tbody>
                    <tfoot>
                        <tr class="total-row">
                            <td>Resumen préstamo</td>
                            <td>Capital: ${formatMoney(capPaid)}</td>
                            <td class="num">Interés: ${formatMoney(intPaid)}</td>
                        </tr>
                    </tfoot>
                </table>
            </div>
        `;
    }).join('');

    // Monthly matrix (12 months)
    const monthColumnTotals = Array.from({ length: 12 }, (_, mIdx) =>
        distributionRows.reduce((acc, r) => acc + r.monthlyTotals[mIdx], 0)
    );

    const monthlyMatrixHtml = distributionRows.map(row => `
        <tr>
            <td class="font-semibold">${escapeHtml(row.identity.shortLabel)}</td>
            ${row.monthlyTotals.map(val => `<td class="num">${val > 0 ? formatCompactNumber(val) : '-'}</td>`).join('')}
            <td class="num font-bold highlight-cell">${formatMoney(row.savingsTotal)}</td>
        </tr>
    `).join('');

    // Detailed monthly payments per member/action
    const memberPaymentDetailsHtml = distributionRows.map(row => {
        const monthRows = Array.from({ length: 12 }, (_, mIdx) => {
            const weekAmounts = [1, 2, 3, 4, 5].map(w => {
                const found = row.mWeekly.find(p => p.month === mIdx && p.week === w);
                return found ? found.amount : 0;
            });
            const weekRecords = row.mWeekly.filter(p => p.month === mIdx && p.amount > 0);
            const feeRecord = row.mMonthly.find(f => f.month === mIdx);
            const feeAmount = feeRecord ? feeRecord.amount : 0;
            const weekSum = weekAmounts.reduce((a, b) => a + b, 0);
            const monthSum = weekSum + feeAmount;

            const hasAnyRecord =
                row.mWeekly.some(p => p.month === mIdx) ||
                row.mMonthly.some(f => f.month === mIdx);

            if (!hasAnyRecord && monthSum === 0) return null;

            const regDates = Array.from(new Set([
                ...weekRecords.map(p => formatDate(p.date)),
                ...(feeRecord && feeRecord.amount > 0 ? [formatDate(feeRecord.date)] : [])
            ].filter(d => d !== '-'))).join(', ');

            return `
                <tr>
                    <td class="font-semibold">${MONTHS_SHORT[mIdx]}</td>
                    ${weekAmounts.map(a => `<td class="center">${a > 0 ? formatCompactNumber(a) : '-'}</td>`).join('')}
                    <td class="num font-semibold">${formatCompactNumber(weekSum)}</td>
                    <td class="num">${feeRecord ? (feeAmount > 0 ? formatCompactNumber(feeAmount) : '0') : '-'}</td>
                    <td class="num font-bold">${formatCompactNumber(monthSum)}</td>
                    <td class="muted small-text">${escapeHtml(regDates || '-')}</td>
                </tr>
            `;
        }).filter(Boolean).join('');

        return `
            <div class="subcard avoid-break">
                <div class="subcard-header">
                    <span><strong>${escapeHtml(row.identity.label)}</strong></span>
                    <span class="muted">Aportes: ${formatMoney(row.weeklySum)} · Cuotas: ${formatMoney(row.monthlySum)} · Total: <strong>${formatMoney(row.savingsTotal)}</strong></span>
                </div>
                <table class="compact-table">
                    <thead>
                        <tr>
                            <th>Mes</th>
                            <th class="center">S1</th>
                            <th class="center">S2</th>
                            <th class="center">S3</th>
                            <th class="center">S4</th>
                            <th class="center">S5</th>
                            <th class="num">Aportes</th>
                            <th class="num">Cuota</th>
                            <th class="num">Total</th>
                            <th>Fecha(s) de registro</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${monthRows || `<tr><td colspan="10" class="empty">Sin aportes registrados en ${year}.</td></tr>`}
                    </tbody>
                    <tfoot>
                        <tr class="total-row">
                            <td colspan="6">Total ${year}</td>
                            <td class="num">${formatMoney(row.weeklySum)}</td>
                            <td class="num">${formatMoney(row.monthlySum)}</td>
                            <td class="num">${formatMoney(row.savingsTotal)}</td>
                            <td></td>
                        </tr>
                    </tfoot>
                </table>
            </div>
        `;
    }).join('');

    // Activities summary & details
    const activitiesSummaryRowsHtml = activitySummaries.length === 0
        ? `<tr><td colspan="9" class="empty">No hay actividades registradas en ${year}.</td></tr>`
        : activitySummaries.map(s => `
            <tr>
                <td>${formatDate(s.activity.date)}</td>
                <td class="font-semibold">${escapeHtml(s.activity.name)}</td>
                <td class="center">${s.ticketsSold}</td>
                <td class="num">${formatMoney(s.activity.ticketPrice)}</td>
                <td class="num">${formatMoney(s.revenue)}</td>
                <td class="num">${formatMoney(s.investment)}</td>
                <td class="num text-purple font-semibold">${formatMoney(s.netProfit)}</td>
                <td class="num">${formatMoney(s.perActionShare)}</td>
                <td class="center">
                    <span class="badge ${s.statusLabel === 'Completada' ? 'badge-emerald' : s.statusLabel === 'Programada' ? 'badge-blue' : 'badge-amber'}">
                        ${s.statusLabel}
                    </span>
                </td>
            </tr>
        `).join('');

    const activityDetailsHtml = activitySummaries.map(s => {
        const rowsHtml = identities.map(identity => {
            const rec = s.records.find(
                r => r.memberId === identity.member.id && sameAlias(r.actionAlias, identity.actionAlias)
            );
            const sold = rec ? rec.ticketsSold : 0;
            const returned = rec ? rec.ticketsReturned : 0;
            const totalExpectedTickets = s.activity.totalTicketsPerMember;
            const pendingTickets = Math.max(0, totalExpectedTickets - sold - returned);
            const expectedVal = totalExpectedTickets * s.activity.ticketPrice;
            const paidVal = sold * s.activity.ticketPrice;
            const pendingVal = Math.max(0, expectedVal - paidVal);

            const statusText = (sold + returned) >= totalExpectedTickets
                ? (paidVal > expectedVal ? 'Superó meta' : 'Completado')
                : 'Pendiente';

            return `
                <tr>
                    <td class="font-semibold">${escapeHtml(identity.shortLabel)}</td>
                    <td class="center">${sold}</td>
                    <td class="center">${returned}</td>
                    <td class="center">${pendingTickets}</td>
                    <td class="num">${formatMoney(paidVal)}</td>
                    <td class="num ${pendingVal > 0 ? 'text-amber font-semibold' : 'muted'}">${formatMoney(pendingVal)}</td>
                    <td class="center">${statusText}</td>
                    <td class="num text-purple font-semibold">${formatMoney(s.perActionShare)}</td>
                </tr>
            `;
        }).join('');

        return `
            <div class="subcard avoid-break">
                <div class="subcard-header">
                    <span><strong>${escapeHtml(s.activity.name)}</strong> — ${formatDate(s.activity.date)} (${s.statusLabel})</span>
                    <span class="muted">Boleto: ${formatMoney(s.activity.ticketPrice)} · Inversión: ${formatMoney(s.investment)} · Ingreso: ${formatMoney(s.revenue)} · <strong>Ganancia: ${formatMoney(s.netProfit)}</strong></span>
                </div>
                <table class="compact-table">
                    <thead>
                        <tr>
                            <th>Socio / Acción</th>
                            <th class="center">Vendidos</th>
                            <th class="center">Devueltos</th>
                            <th class="center">Sin reportar</th>
                            <th class="num">Recaudado</th>
                            <th class="num">Por pagar</th>
                            <th class="center">Estado</th>
                            <th class="num">Parte ganancia</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${rowsHtml}
                    </tbody>
                    <tfoot>
                        <tr class="total-row">
                            <td>TOTAL</td>
                            <td class="center">${s.ticketsSold}</td>
                            <td class="center">${s.ticketsReturned}</td>
                            <td class="center">-</td>
                            <td class="num">${formatMoney(s.revenue)}</td>
                            <td class="num">${formatMoney(s.pendingAmount)}</td>
                            <td class="center">-</td>
                            <td class="num">${formatMoney(s.netProfit)}</td>
                        </tr>
                    </tfoot>
                </table>
            </div>
        `;
    }).join('');

    const activityMatrixHtml = activitySummaries.length > 0 ? `
        <h3 class="subsection-title">Resumen de ganancias por actividad para cada socio / acción</h3>
        <table>
            <thead>
                <tr>
                    <th>Socio / Acción</th>
                    ${activitySummaries.map(s => `<th class="num">${escapeHtml(s.activity.name)}</th>`).join('')}
                    <th class="num">Total Actividades</th>
                </tr>
            </thead>
            <tbody>
                ${identities.map(identity => `
                    <tr>
                        <td class="font-semibold">${escapeHtml(identity.shortLabel)}</td>
                        ${activitySummaries.map(s => `<td class="num">${formatMoney(s.perActionShare)}</td>`).join('')}
                        <td class="num font-bold highlight-cell">${formatMoney(activitySharePerAction)}</td>
                    </tr>
                `).join('')}
            </tbody>
            <tfoot>
                <tr class="total-row">
                    <td>TOTAL</td>
                    ${activitySummaries.map(s => `<td class="num">${formatMoney(s.netProfit)}</td>`).join('')}
                    <td class="num">${formatMoney(totalActivityNetProfit)}</td>
                </tr>
            </tfoot>
        </table>
    ` : '';

    return `<!doctype html>
<html lang="es">
<head>
<meta charset="UTF-8" />
<title>Reporte General del Banquito - ${year}</title>
<style>
    @page {
        size: letter portrait;
        margin: 12mm 12mm 14mm 12mm;
    }

    * {
        box-sizing: border-box;
        -webkit-print-color-adjust: exact !important;
        print-color-adjust: exact !important;
    }

    body {
        font-family: 'Segoe UI', -apple-system, BlinkMacSystemFont, Roboto, Helvetica, Arial, sans-serif;
        color: #1e293b;
        font-size: 10.5px;
        line-height: 1.42;
        margin: 0;
        padding: 0;
        background: #ffffff;
    }

    .header {
        background: linear-gradient(135deg, #0f172a 0%, #1e293b 65%, #312e81 100%);
        color: #ffffff;
        padding: 18px 22px;
        border-radius: 10px;
        margin-bottom: 14px;
    }

    .header-top {
        display: flex;
        justify-content: space-between;
        align-items: flex-start;
        gap: 12px;
    }

    .header h1 {
        margin: 0 0 4px 0;
        font-size: 20px;
        font-weight: 800;
        letter-spacing: -0.02em;
    }

    .header-sub {
        font-size: 10px;
        color: #cbd5e1;
        margin: 0;
    }

    .header-badge {
        background: rgba(255, 255, 255, 0.14);
        border: 1px solid rgba(255, 255, 255, 0.25);
        padding: 4px 10px;
        border-radius: 999px;
        font-size: 10px;
        font-weight: 700;
        white-space: nowrap;
    }

    .kpi-grid {
        display: grid;
        grid-template-columns: repeat(4, 1fr);
        gap: 10px;
        margin-bottom: 16px;
    }

    .kpi-card {
        border: 1px solid #e2e8f0;
        border-radius: 8px;
        padding: 10px 12px;
        background: #f8fafc;
    }

    .kpi-card.primary { background: #eff6ff; border-color: #bfdbfe; }
    .kpi-card.emerald { background: #ecfdf5; border-color: #a7f3d0; }
    .kpi-card.purple { background: #faf5ff; border-color: #e9d5ff; }
    .kpi-card.amber { background: #fffbeb; border-color: #fde68a; }

    .kpi-label {
        font-size: 9px;
        text-transform: uppercase;
        letter-spacing: 0.04em;
        color: #64748b;
        font-weight: 700;
        margin-bottom: 4px;
    }

    .kpi-value {
        font-size: 16px;
        font-weight: 800;
        color: #0f172a;
    }

    .kpi-note {
        font-size: 8.5px;
        color: #64748b;
        margin-top: 2px;
    }

    h2.section-title {
        font-size: 13.5px;
        font-weight: 800;
        color: #0f172a;
        border-left: 4px solid #312e81;
        padding-left: 8px;
        margin: 18px 0 8px 0;
        page-break-after: avoid;
        break-after: avoid;
    }

    h3.subsection-title {
        font-size: 11px;
        font-weight: 700;
        color: #1e293b;
        margin: 12px 0 6px 0;
        page-break-after: avoid;
        break-after: avoid;
    }

    table {
        width: 100%;
        border-collapse: collapse;
        margin-bottom: 10px;
        font-size: 9.5px;
    }

    thead {
        display: table-header-group;
    }

    tr {
        break-inside: avoid;
        page-break-inside: avoid;
    }

    th {
        background: #1e293b;
        color: #ffffff;
        font-weight: 700;
        text-align: left;
        padding: 6px 7px;
        border: 1px solid #1e293b;
        font-size: 9px;
    }

    td {
        padding: 5px 7px;
        border: 1px solid #e2e8f0;
        vertical-align: middle;
    }

    tbody tr:nth-child(even) {
        background: #f8fafc;
    }

    tfoot tr.total-row td,
    tr.total-row td {
        background: #e2e8f0 !important;
        font-weight: 800;
        color: #0f172a;
        border-top: 2px solid #94a3b8;
    }

    .compact-table {
        margin-bottom: 0;
        font-size: 9px;
    }

    .compact-table th {
        background: #334155;
        border-color: #334155;
        padding: 4px 6px;
        font-size: 8.5px;
    }

    .compact-table td {
        padding: 4px 6px;
    }

    .subcard {
        border: 1px solid #cbd5e1;
        border-radius: 6px;
        overflow: hidden;
        margin-bottom: 10px;
    }

    .subcard-header {
        background: #f1f5f9;
        padding: 6px 8px;
        display: flex;
        justify-content: space-between;
        align-items: center;
        gap: 8px;
        border-bottom: 1px solid #cbd5e1;
        font-size: 9.5px;
    }

    .avoid-break {
        break-inside: avoid;
        page-break-inside: avoid;
    }

    .page-break {
        page-break-before: always;
        break-before: page;
    }

    .num { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
    .center { text-align: center; }
    .font-semibold { font-weight: 600; }
    .font-bold { font-weight: 800; }
    .muted { color: #64748b; }
    .small-text { font-size: 8.5px; }
    .text-emerald { color: #047857; }
    .text-purple { color: #6d28d9; }
    .text-amber { color: #b45309; }
    .text-rose { color: #be123c; }
    .highlight-cell { background: #eff6ff !important; color: #1e3a8a; }

    .empty {
        text-align: center;
        color: #64748b;
        font-style: italic;
        padding: 10px;
    }

    .badge {
        display: inline-block;
        padding: 1px 6px;
        border-radius: 999px;
        font-size: 8px;
        font-weight: 700;
        text-transform: uppercase;
        letter-spacing: 0.03em;
    }

    .badge-emerald { background: #dcfce7; color: #166534; }
    .badge-amber { background: #fef3c7; color: #92400e; }
    .badge-red { background: #fee2e2; color: #991b1b; }
    .badge-purple { background: #f3e8ff; color: #6b21a8; }
    .badge-blue { background: #dbeafe; color: #1e40af; }
    .badge-slate { background: #e2e8f0; color: #475569; }

    .note-box {
        background: #f8fafc;
        border: 1px solid #e2e8f0;
        border-left: 3px solid #64748b;
        border-radius: 6px;
        padding: 8px 10px;
        font-size: 9px;
        color: #475569;
        margin-bottom: 12px;
    }

    .obs-list {
        margin: 0;
        padding-left: 16px;
        font-size: 9.5px;
        color: #334155;
    }

    .obs-list li {
        margin-bottom: 4px;
    }

    .footer-note {
        margin-top: 16px;
        padding-top: 8px;
        border-top: 1px solid #cbd5e1;
        display: flex;
        justify-content: space-between;
        font-size: 8.5px;
        color: #64748b;
    }
</style>
</head>
<body>
    <div class="header">
        <div class="header-top">
            <div>
                <h1>Reporte General del Banquito — ${year}</h1>
                <p class="header-sub">
                    Generado el ${generatedDateStr} · ${members.length} socios (${totalActions} acciones) · ${yearLoans.length} préstamos · ${yearWeeklyPayments.length} aportes semanales · ${yearMonthlyFees.length} cuotas mensuales · ${yearActivities.length} actividades · ${yearExpenses.length} gastos
                </p>
            </div>
            <span class="header-badge">Ejercicio ${year}</span>
        </div>
    </div>

    <div class="kpi-grid">
        <div class="kpi-card emerald">
            <div class="kpi-label">Dinero en Caja</div>
            <div class="kpi-value">${formatMoney(cashOnHand)}</div>
            <div class="kpi-note">Disponible actualmente</div>
        </div>
        <div class="kpi-card primary">
            <div class="kpi-label">Ahorro Total (Activos)</div>
            <div class="kpi-value">${formatMoney(totalAssets)}</div>
            <div class="kpi-note">Aportes + Ganancias − Gastos</div>
        </div>
        <div class="kpi-card amber">
            <div class="kpi-label">Por Cobrar</div>
            <div class="kpi-value">${formatMoney(pendingLoansAmount + pendingActivitiesAmount)}</div>
            <div class="kpi-note">Préstamos + Actividades</div>
        </div>
        <div class="kpi-card purple">
            <div class="kpi-label">Total Esperado Final</div>
            <div class="kpi-value">${formatMoney(projectedTotal)}</div>
            <div class="kpi-note">Caja + Por cobrar</div>
        </div>
    </div>

    <h2 class="section-title">1. Resumen Financiero General</h2>
    <table>
        <thead>
            <tr>
                <th>Concepto</th>
                <th class="num">Monto</th>
            </tr>
        </thead>
        <tbody>
            <tr><td>Aportes semanales (${year})</td><td class="num">${formatMoney(totalWeekly)}</td></tr>
            <tr><td>Cuotas / rifas mensuales (${year})</td><td class="num">${formatMoney(totalMonthly)}</td></tr>
            <tr class="total-row"><td>Total aportado por los socios</td><td class="num">${formatMoney(grandTotalSavings)}</td></tr>
            <tr><td>Volumen total prestado (${year})</td><td class="num">${formatMoney(totalLentVolume)}</td></tr>
            <tr><td>Capital prestado actualmente en calle (préstamos activos)</td><td class="num">${formatMoney(principalOutstanding)}</td></tr>
            <tr><td>Intereses cobrados — Socios (${year})</td><td class="num">${formatMoney(interestFromMembers)}</td></tr>
            <tr><td>Intereses cobrados — Externos (${year})</td><td class="num">${formatMoney(interestFromExternal)}</td></tr>
            <tr class="total-row"><td>Total intereses cobrados por préstamos (${year})</td><td class="num text-emerald">${formatMoney(totalInterestCollected)}</td></tr>
            <tr><td>Parte de intereses por acción (1 / ${totalActions})</td><td class="num">${formatMoney(loanSharePerAction)}</td></tr>
            <tr><td>Ingresos brutos de actividades y rifas (${year})</td><td class="num">${formatMoney(totalActivityRevenue)}</td></tr>
            <tr><td>Inversión total en actividades y rifas (${year})</td><td class="num">${formatMoney(totalActivityInvestment)}</td></tr>
            <tr class="total-row"><td>Ganancia neta de actividades y rifas (${year})</td><td class="num text-purple">${formatMoney(totalActivityNetProfit)}</td></tr>
            <tr><td>Parte de actividades por acción (1 / ${totalActions})</td><td class="num">${formatMoney(activitySharePerAction)}</td></tr>
            <tr><td>Gastos operativos del Banquito (${yearExpenses.length} registros en ${year})</td><td class="num text-rose">-${formatMoney(totalExpenses)}</td></tr>
            <tr><td>Descuento de gastos por acción (1 / ${totalActions})</td><td class="num text-rose">-${formatMoney(expenseSharePerAction)}</td></tr>
            <tr class="total-row"><td>Ahorro Total / Activos (Aportes + Intereses + Actividades − Gastos)</td><td class="num">${formatMoney(totalAssets)}</td></tr>
            <tr class="total-row"><td>Dinero en Caja Disponible (Activos − Capital prestado activo)</td><td class="num text-emerald">${formatMoney(cashOnHand)}</td></tr>
            <tr><td>Saldo por cobrar en préstamos activos/vencidos</td><td class="num">${formatMoney(pendingLoansAmount)}</td></tr>
            <tr><td>Saldo por cobrar en actividades / boletos pendientes</td><td class="num">${formatMoney(pendingActivitiesAmount)}</td></tr>
            <tr class="total-row"><td>Total Esperado al Cobrar Todo lo Pendiente</td><td class="num highlight-cell">${formatMoney(projectedTotal)}</td></tr>
        </tbody>
    </table>
    <div class="note-box">
        <strong>Estado de cartera:</strong> Capital pendiente de préstamos activos: <strong>${formatMoney(principalOutstanding)}</strong>.
        Préstamos pagados completamente: <strong>${loans.filter(l => l.status === 'paid').length}</strong> de <strong>${loans.length}</strong>.
        Las cifras de intereses y ganancias de actividades se distribuyen equitativamente entre las <strong>${totalActions}</strong> acciones registradas.
    </div>

    <h2 class="section-title">2. Distribución — Lo que Debe Recibir Cada Socio / Acción</h2>
    <table>
        <thead>
            <tr>
                <th>Socio / Acción</th>
                <th class="num">Aportes Sem.</th>
                <th class="num">Cuotas Mens.</th>
                <th class="num">Total Aportado</th>
                <th class="num">Part. Préstamos</th>
                <th class="num">Part. Actividades</th>
                <th class="num">Gastos</th>
                <th class="num">Total a Recibir</th>
            </tr>
        </thead>
        <tbody>
            ${distributionBodyHtml}
        </tbody>
        <tfoot>
            <tr class="total-row">
                <td>TOTAL GENERAL (${totalActions} acciones)</td>
                <td class="num">${formatMoney(totalWeekly)}</td>
                <td class="num">${formatMoney(totalMonthly)}</td>
                <td class="num">${formatMoney(grandTotalSavings)}</td>
                <td class="num">${formatMoney(totalInterestCollected)}</td>
                <td class="num">${formatMoney(totalActivityNetProfit)}</td>
                <td class="num text-rose">-${formatMoney(totalExpenses)}</td>
                <td class="num">${formatMoney(totalAssets)}</td>
            </tr>
        </tfoot>
    </table>
    <div class="note-box">
        Criterio: Cada acción recibe su ahorro acumulado (aportes semanales + cuotas mensuales de ${year}) más su parte proporcional de intereses de préstamos (${formatMoney(loanSharePerAction)}) y ganancia neta de actividades (${formatMoney(activitySharePerAction)}), menos su parte proporcional de gastos operativos (${formatMoney(expenseSharePerAction)}).
    </div>

    <h2 class="section-title">3. Directorio de Socios</h2>
    <table>
        <thead>
            <tr>
                <th>Socio</th>
                <th>Cédula</th>
                <th>Teléfono</th>
                <th>Acciones</th>
                <th>Fecha de Ingreso</th>
                <th>Estado</th>
            </tr>
        </thead>
        <tbody>
            ${directoryBodyHtml}
        </tbody>
    </table>

    <div class="page-break"></div>

    <h2 class="section-title">4. Reporte de Préstamos</h2>
    <h3 class="subsection-title">4.1 Listado general de préstamos</h3>
    <table>
        <thead>
            <tr>
                <th>Inicio</th>
                <th>Prestatario</th>
                <th>Tipo</th>
                <th class="num">Monto</th>
                <th class="center">Tasa</th>
                <th class="num">Capital pagado</th>
                <th class="num">Interés cobrado</th>
                <th class="num">Saldo pend.</th>
                <th>Último pago</th>
                <th class="center">Estado</th>
            </tr>
        </thead>
        <tbody>
            ${loansListHtml}
        </tbody>
        ${yearLoans.length > 0 ? `
        <tfoot>
            <tr class="total-row">
                <td colspan="3">TOTAL (${yearLoans.length} préstamos)</td>
                <td class="num">${formatMoney(totalLoansAmount)}</td>
                <td></td>
                <td class="num">${formatMoney(totalLoansPrincipalPaid)}</td>
                <td class="num">${formatMoney(totalLoansInterestAllTime)}</td>
                <td class="num">${formatMoney(pendingLoansAmount)}</td>
                <td colspan="2"></td>
            </tr>
        </tfoot>` : ''}
    </table>

    <h3 class="subsection-title">4.2 Interés cobrado por prestatario (${year})</h3>
    <table>
        <thead>
            <tr>
                <th>Prestatario</th>
                <th>Tipo</th>
                <th class="center"># Préstamos</th>
                <th class="num">Total prestado</th>
                <th class="num">Capital pagado</th>
                <th class="num">Interés cobrado (${year})</th>
            </tr>
        </thead>
        <tbody>
            ${borrowerSummaryHtml}
        </tbody>
        ${borrowerSummaries.length > 0 ? `
        <tfoot>
            <tr class="total-row">
                <td colspan="2">TOTAL</td>
                <td class="center">${borrowerSummaries.reduce((a, b) => a + b.count, 0)}</td>
                <td class="num">${formatMoney(borrowerSummaries.reduce((a, b) => a + b.totalLent, 0))}</td>
                <td class="num">${formatMoney(borrowerSummaries.reduce((a, b) => a + b.principalPaid, 0))}</td>
                <td class="num">${formatMoney(totalInterestCollected)}</td>
            </tr>
        </tfoot>` : ''}
    </table>

    <h3 class="subsection-title">4.3 Detalle paso a paso de abonos por préstamo</h3>
    ${loanPaymentDetailsHtml || '<p class="muted">No hay préstamos para detallar.</p>'}

    <div class="page-break"></div>

    <h2 class="section-title">5. Aportes Semanales y Cuotas Mensuales (${year})</h2>
    <h3 class="subsection-title">5.1 Resumen mensual por socio / acción (en dólares)</h3>
    <table>
        <thead>
            <tr>
                <th>Socio / Acción</th>
                ${MONTHS_SHORT.map(m => `<th class="num">${m}</th>`).join('')}
                <th class="num">Total</th>
            </tr>
        </thead>
        <tbody>
            ${monthlyMatrixHtml}
        </tbody>
        <tfoot>
            <tr class="total-row">
                <td>TOTAL</td>
                ${monthColumnTotals.map(t => `<td class="num">${t > 0 ? formatCompactNumber(t) : '-'}</td>`).join('')}
                <td class="num">${formatMoney(grandTotalSavings)}</td>
            </tr>
        </tfoot>
    </table>

    <h3 class="subsection-title">5.2 Detalle semanal y fechas de registro por socio</h3>
    ${memberPaymentDetailsHtml}

    <div class="page-break"></div>

    <h2 class="section-title">6. Actividades y Rifas (${year})</h2>
    <h3 class="subsection-title">6.1 Resumen de actividades</h3>
    <table>
        <thead>
            <tr>
                <th>Fecha</th>
                <th>Actividad</th>
                <th class="center">Boletos</th>
                <th class="num">Precio</th>
                <th class="num">Ingreso</th>
                <th class="num">Inversión</th>
                <th class="num">Ganancia</th>
                <th class="num">Por acción</th>
                <th class="center">Estado</th>
            </tr>
        </thead>
        <tbody>
            ${activitiesSummaryRowsHtml}
        </tbody>
        ${activitySummaries.length > 0 ? `
        <tfoot>
            <tr class="total-row">
                <td colspan="2">TOTAL (${activitySummaries.length} actividades)</td>
                <td class="center">${activitySummaries.reduce((a, b) => a + b.ticketsSold, 0)}</td>
                <td></td>
                <td class="num">${formatMoney(totalActivityRevenue)}</td>
                <td class="num">${formatMoney(totalActivityInvestment)}</td>
                <td class="num">${formatMoney(totalActivityNetProfit)}</td>
                <td class="num">${formatMoney(activitySharePerAction)}</td>
                <td></td>
            </tr>
        </tfoot>` : ''}
    </table>

    <h3 class="subsection-title">6.2 Detalle de boletos y recaudación por actividad</h3>
    ${activityDetailsHtml || `<p class="muted">No hay actividades registradas en ${year}.</p>`}

    ${activityMatrixHtml}

    <h2 class="section-title">7. Gastos Operativos del Banquito (${year})</h2>
    <table>
        <thead>
            <tr>
                <th>Fecha</th>
                <th>Descripción</th>
                <th>Categoría</th>
                <th>Notas</th>
                <th class="num">Monto</th>
            </tr>
        </thead>
        <tbody>
            ${expensesRowsHtml}
        </tbody>
        ${yearExpenses.length > 0 ? `
        <tfoot>
            <tr class="total-row">
                <td colspan="4">TOTAL GASTOS (${yearExpenses.length} registros · -${formatMoney(expenseSharePerAction)} por acción)</td>
                <td class="num text-rose">-${formatMoney(totalExpenses)}</td>
            </tr>
        </tfoot>` : ''}
    </table>

    <h2 class="section-title">8. Observaciones y Puntos a Revisar</h2>
    <div class="note-box">
        ${observations.length === 0
            ? 'No se detectaron inconsistencias o saldos pendientes relevantes en los registros.'
            : `<ul class="obs-list">${observations.map(item => `<li>${item}</li>`).join('')}</ul>`
        }
    </div>

    <div class="footer-note">
        <span>Banquito App — Reporte General del Ejercicio ${year}</span>
        <span>Generado desde datos en vivo el ${generatedDateStr}</span>
    </div>
</body>
</html>`;
};

const printHtmlDocument = (html: string, title: string): void => {
    const originalTitle = document.title;
    document.title = title;

    const iframe = document.createElement('iframe');
    iframe.setAttribute('aria-hidden', 'true');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    iframe.style.visibility = 'hidden';

    let cleanedUp = false;
    const cleanup = () => {
        if (cleanedUp) return;
        cleanedUp = true;
        document.title = originalTitle;
        if (iframe.parentNode) {
            iframe.parentNode.removeChild(iframe);
        }
    };

    iframe.onload = () => {
        const win = iframe.contentWindow;
        if (!win) {
            cleanup();
            return;
        }
        win.addEventListener('afterprint', cleanup, { once: true });
        requestAnimationFrame(() => {
            win.focus();
            win.print();
        });
        setTimeout(cleanup, 60000);
    };

    iframe.srcdoc = html;
    document.body.appendChild(iframe);
};

export const buildMemberReportHtml = ({
    year,
    member,
    actionAlias,
    weeklyPayments,
    monthlyFees,
    loanShare,
    activityShare,
    expenseShare,
    totalReceive,
}: MemberReportPrintInput): string => {
    const hasAliases = Boolean(member.aliases && member.aliases.length > 0);
    const activeAction = actionAlias || (hasAliases ? member.aliases![0] : '');

    const filteredPayments = weeklyPayments.filter(p =>
        p.memberId === member.id &&
        p.year === year &&
        (hasAliases ? (p.actionAlias || '') === activeAction : true)
    );
    const filteredFees = monthlyFees.filter(f =>
        f.memberId === member.id &&
        f.year === year &&
        (hasAliases ? (f.actionAlias || '') === activeAction : true)
    );

    const totalWeeklyPaid = filteredPayments.reduce((acc, curr) => acc + curr.amount, 0);
    const totalFeesPaid = filteredFees.reduce((acc, curr) => acc + curr.amount, 0);
    const totalSavings = totalWeeklyPaid + totalFeesPaid;
    const memberInitial = escapeHtml((member.name || 'S').trim().charAt(0).toUpperCase() || 'S');
    const generatedDateStr = new Date().toLocaleDateString('es-EC', {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
    });

    const formatCellAmount = (amount: number): string =>
        Number.isInteger(amount) ? `$${amount}` : `$${amount.toFixed(2)}`;

    const monthRowsHtml = MONTHS_FULL.map((monthName, monthIdx) => {
        let monthSum = 0;
        const weekCells = [1, 2, 3, 4, 5].map(weekNum => {
            const p = filteredPayments.find(wp => wp.month === monthIdx && wp.week === weekNum);
            if (p && p.amount > 0) {
                monthSum += p.amount;
                const pillVariant =
                    p.amount < 7
                        ? 'pill-week-warn'
                        : p.amount === 7
                            ? 'pill-week'
                            : 'pill-week-over';
                return `<td><span class="pill ${pillVariant}">${formatCellAmount(p.amount)}</span></td>`;
            }
            return `<td><span class="empty-dot">—</span></td>`;
        }).join('');

        const fee = filteredFees.find(f => f.month === monthIdx);
        let feeCell = `<td><span class="empty-dot">—</span></td>`;
        if (fee && fee.amount > 0) {
            monthSum += fee.amount;
            feeCell = `<td><span class="pill pill-fee">&#10003; ${formatCellAmount(fee.amount)}</span></td>`;
        }

        return `
            <tr>
                <td class="month-cell">${monthName}</td>
                ${weekCells}
                ${feeCell}
                <td class="month-total">${monthSum > 0 ? formatMoney(monthSum) : '<span class="empty-dot">$0.00</span>'}</td>
            </tr>
        `;
    }).join('');

    const signedActivityText = `${activityShare >= 0 ? '+' : '-'}${formatMoney(Math.abs(activityShare))}`;

    return `<!DOCTYPE html>
<html lang="es">
<head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Reporte Individual - ${escapeHtml(member.name)}${activeAction ? ` (${escapeHtml(activeAction)})` : ''} - ${year}</title>
    <style>
        @page {
            size: letter portrait;
            margin: 9mm 11mm;
        }
        * {
            box-sizing: border-box;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
        }
        html, body {
            margin: 0;
            padding: 0;
            height: auto;
            background: #ffffff;
            color: #0f172a;
            font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, Arial, sans-serif;
            font-size: 12px;
            line-height: 1.35;
        }
        .sheet {
            width: 100%;
            max-width: 780px;
            margin: 0 auto;
            padding: 4px 0;
            break-inside: avoid;
            page-break-inside: avoid;
        }
        .header {
            display: flex;
            justify-content: space-between;
            align-items: center;
            padding-bottom: 14px;
            border-bottom: 1.5px solid #e2e8f0;
            margin-bottom: 14px;
        }
        .identity {
            display: flex;
            align-items: center;
            gap: 12px;
        }
        .avatar {
            width: 44px;
            height: 44px;
            border-radius: 999px;
            background: linear-gradient(135deg, #4f46e5, #7c3aed);
            color: #ffffff;
            font-weight: 800;
            font-size: 19px;
            display: flex;
            align-items: center;
            justify-content: center;
            flex-shrink: 0;
        }
        .member-name {
            margin: 0;
            font-size: 22px;
            font-weight: 800;
            color: #0f172a;
            letter-spacing: -0.02em;
            line-height: 1.15;
        }
        .subtitle-row {
            display: flex;
            align-items: center;
            gap: 8px;
            margin-top: 3px;
            font-size: 12.5px;
            color: #64748b;
        }
        .action-badge {
            display: inline-block;
            background: #eef2ff;
            color: #4338ca;
            border: 1px solid #c7d2fe;
            border-radius: 999px;
            padding: 2px 9px;
            font-size: 11px;
            font-weight: 700;
        }
        .meta-right {
            text-align: right;
            font-size: 11.5px;
            color: #64748b;
        }
        .meta-brand {
            font-weight: 800;
            color: #4f46e5;
            font-size: 12.5px;
            text-transform: uppercase;
            letter-spacing: 0.04em;
        }
        .hero-box {
            background: #f8fafc;
            border: 1px solid #e2e8f0;
            border-radius: 14px;
            padding: 15px 18px;
            text-align: center;
            margin-bottom: 14px;
        }
        .hero-label {
            font-size: 11px;
            font-weight: 700;
            text-transform: uppercase;
            letter-spacing: 0.05em;
            color: #64748b;
            margin-bottom: 4px;
        }
        .hero-amount {
            font-size: 36px;
            font-weight: 900;
            color: #0f172a;
            letter-spacing: -0.03em;
            line-height: 1.1;
        }
        .hero-formula {
            margin-top: 6px;
            font-size: 12px;
            color: #475569;
        }
        .kpi-grid {
            display: grid;
            grid-template-columns: repeat(5, 1fr);
            gap: 8px;
            margin-bottom: 14px;
        }
        .kpi-card {
            border-radius: 10px;
            padding: 12px 11px;
            color: #ffffff;
        }
        .kpi-blue { background: #2563eb; }
        .kpi-purple { background: #9333ea; }
        .kpi-green { background: #059669; }
        .kpi-amber { background: #d97706; }
        .kpi-rose { background: #e11d48; }
        .kpi-label {
            font-size: 10.5px;
            font-weight: 600;
            opacity: 0.94;
            margin-bottom: 4px;
            line-height: 1.2;
        }
        .kpi-value {
            font-size: 17px;
            font-weight: 800;
            letter-spacing: -0.02em;
            font-variant-numeric: tabular-nums;
        }
        .table-card {
            border: 1px solid #e2e8f0;
            border-radius: 14px;
            overflow: hidden;
            margin-bottom: 12px;
        }
        .table-header-bar {
            display: flex;
            justify-content: space-between;
            align-items: center;
            padding: 10px 14px;
            background: #f8fafc;
            border-bottom: 1px solid #e2e8f0;
        }
        .table-title {
            font-size: 14px;
            font-weight: 800;
            color: #1e293b;
        }
        .table-subtitle {
            font-size: 11.5px;
            color: #64748b;
        }
        table {
            width: 100%;
            border-collapse: collapse;
        }
        th {
            background: #f8fafc;
            color: #64748b;
            font-size: 11px;
            font-weight: 700;
            text-transform: uppercase;
            letter-spacing: 0.03em;
            padding: 9px 7px;
            border-bottom: 1px solid #e2e8f0;
            text-align: center;
        }
        th:first-child {
            text-align: left;
            padding-left: 14px;
        }
        th:last-child {
            text-align: right;
            padding-right: 14px;
        }
        th.raffle-col {
            background: #faf5ff;
            color: #7e22ce;
        }
        td {
            padding: 10.5px 7px;
            border-bottom: 1px solid #f1f5f9;
            text-align: center;
            font-variant-numeric: tabular-nums;
        }
        tr:last-child td {
            border-bottom: none;
        }
        .month-cell {
            text-align: left;
            padding-left: 14px;
            font-weight: 600;
            color: #334155;
            font-size: 13px;
        }
        .month-total {
            text-align: right;
            padding-right: 14px;
            font-weight: 700;
            color: #0f172a;
            font-size: 13px;
        }
        .pill {
            display: inline-flex;
            align-items: center;
            justify-content: center;
            padding: 4px 11px;
            border-radius: 8px;
            font-size: 12px;
            font-weight: 700;
            line-height: 1.15;
        }
        .pill-week {
            background: #d1fae5;
            color: #047857;
            border: 1px solid #a7f3d0;
        }
        .pill-week-warn {
            background: #fef3c7;
            color: #b45309;
            border: 1px solid #fde68a;
        }
        .pill-week-over {
            background: #ffe4e6;
            color: #be123c;
            border: 1px solid #fecdd3;
        }
        .pill-fee {
            background: #f3e8ff;
            color: #7e22ce;
            border: 1px solid #e9d5ff;
        }
        .empty-dot {
            color: #cbd5e1;
            font-size: 13px;
        }
        tfoot td {
            background: #f1f5f9;
            border-top: 1.5px solid #cbd5e1;
            padding: 11px 7px;
            font-weight: 800;
            color: #0f172a;
            font-size: 12.5px;
        }
        tfoot td:first-child {
            text-align: left;
            padding-left: 14px;
        }
        tfoot td:last-child {
            text-align: right;
            padding-right: 10px;
            color: #312e81;
        }
        .footer-note {
            display: flex;
            justify-content: space-between;
            align-items: center;
            font-size: 9px;
            color: #94a3b8;
            padding-top: 4px;
            border-top: 1px solid #f1f5f9;
        }
    </style>
</head>
<body>
    <div class="sheet">
        <div class="header">
            <div class="identity">
                <div class="avatar">${memberInitial}</div>
                <div>
                    <h1 class="member-name">${escapeHtml(member.name)}</h1>
                    <div class="subtitle-row">
                        <span>Detalle de Fin de Año ${year}</span>
                        ${activeAction ? `<span class="action-badge">${escapeHtml(activeAction)}</span>` : ''}
                    </div>
                </div>
            </div>
            <div class="meta-right">
                <div class="meta-brand">Banquito App</div>
                <div>Emitido: ${escapeHtml(generatedDateStr)}</div>
            </div>
        </div>

        <div class="hero-box">
            <div class="hero-label">Total a Recibir (${year})</div>
            <div class="hero-amount">${formatMoney(totalReceive)}</div>
            <div class="hero-formula">
                Ahorro (${formatMoney(totalSavings)}) + Préstamos (${formatMoney(loanShare)}) + Actividades (${formatMoney(activityShare)}) − Gastos (${formatMoney(expenseShare)})
            </div>
        </div>

        <div class="kpi-grid">
            <div class="kpi-card kpi-blue">
                <div class="kpi-label">Aportes Semanales</div>
                <div class="kpi-value">${formatMoney(totalWeeklyPaid)}</div>
            </div>
            <div class="kpi-card kpi-purple">
                <div class="kpi-label">Rifas Mensuales</div>
                <div class="kpi-value">${formatMoney(totalFeesPaid)}</div>
            </div>
            <div class="kpi-card kpi-green">
                <div class="kpi-label">Ganancia Préstamos</div>
                <div class="kpi-value">+${formatMoney(loanShare)}</div>
            </div>
            <div class="kpi-card kpi-amber">
                <div class="kpi-label">Ganancia Actividades</div>
                <div class="kpi-value">${signedActivityText}</div>
            </div>
            <div class="kpi-card kpi-rose">
                <div class="kpi-label">Parte de Gastos</div>
                <div class="kpi-value">-${formatMoney(expenseShare)}</div>
            </div>
        </div>

        <div class="table-card">
            <div class="table-header-bar">
                <span class="table-title">Historial de Pagos ${year}</span>
                <span class="table-subtitle">Detalle mensual de aportaciones semanales y rifas</span>
            </div>
            <table>
                <thead>
                    <tr>
                        <th>Mes</th>
                        <th>Sem 1</th>
                        <th>Sem 2</th>
                        <th>Sem 3</th>
                        <th>Sem 4</th>
                        <th>Sem 5</th>
                        <th class="raffle-col">Rifa</th>
                        <th>Total Mes</th>
                    </tr>
                </thead>
                <tbody>
                    ${monthRowsHtml}
                </tbody>
                <tfoot>
                    <tr>
                        <td>TOTAL ANUAL ${year}</td>
                        <td colspan="5">Aportes Semanales: ${formatMoney(totalWeeklyPaid)}</td>
                        <td>${formatMoney(totalFeesPaid)}</td>
                        <td>${formatMoney(totalSavings)}</td>
                    </tr>
                </tfoot>
            </table>
        </div>

        <div class="footer-note">
            <span>Banquito App — Reporte Individual del Socio (${year})</span>
            <span>${escapeHtml(member.name)}${activeAction ? ` · ${escapeHtml(activeAction)}` : ''}</span>
        </div>
    </div>
</body>
</html>`;
};

export const printGeneralReport = (input: GeneralReportPrintInput): void => {
    const html = buildGeneralReportHtml(input);
    printHtmlDocument(html, `Reporte General Banquito ${input.year}`);
};

export const printMemberReport = (input: MemberReportPrintInput): void => {
    const html = buildMemberReportHtml(input);
    const actionPart = input.actionAlias ? ` - ${input.actionAlias}` : '';
    printHtmlDocument(html, `Reporte - ${input.member.name}${actionPart} - ${input.year}`);
};
