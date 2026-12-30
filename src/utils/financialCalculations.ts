import type { Activity, Loan, MemberActivity } from '../types';

export const isUtcMidnightDate = (dateStr?: string): boolean => {
    if (!dateStr) return false;
    return /^\d{4}-\d{2}-\d{2}$/.test(dateStr) || /T00:00:00(\.0+)?(Z|\+00:00)?$/i.test(dateStr);
};

export const getYearFromDate = (dateStr?: string): number | null => {
    if (!dateStr) return null;
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return null;
    return isUtcMidnightDate(dateStr) ? d.getUTCFullYear() : d.getFullYear();
};

export const sameActionAlias = (a?: string | null, b?: string | null): boolean =>
    (a || '') === (b || '');

export const formatSignedMoney = (amount: number): string => {
    const safe = Number.isFinite(amount) ? amount : 0;
    const abs = Math.abs(safe).toFixed(2);
    return safe >= 0 ? `+$${abs}` : `-$${abs}`;
};

export interface LoanOverdueBreakdownItem {
    date: Date;
    principal: number;
    interest: number;
}

export interface LoanDueCalculation {
    principal: number;
    baseInterest: number;
    overdueInterest: number;
    totalInterest: number;
    totalDue: number;
    totalPaid: number;
    remaining: number;
    monthsOverdue: number;
    breakdown: LoanOverdueBreakdownItem[];
}

/**
 * Calculates total due, base interest, monthly overdue interest (mora), and remaining balance
 * for a loan using the same rules across Loans, Dashboard, GeneralReport, and printed PDFs.
 */
export const calculateLoanTotalDue = (loan: Loan): LoanDueCalculation => {
    const totalPaid = loan.payments.reduce((acc, curr) => acc + curr.amount, 0);
    const baseInterest = loan.amount * (loan.interestRate / 100);

    if (!loan.endDate) {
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

    const now = new Date();
    const [year, month, day] = loan.endDate.split('T')[0].split('-');
    const endDate = new Date(Number(year), Number(month) - 1, Number(day), 23, 59, 59, 999);

    if (isNaN(endDate.getTime()) || now <= endDate) {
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

    let overdueInterest = 0;
    const breakdown: LoanOverdueBreakdownItem[] = [];
    const currentDate = new Date(endDate);

    while (currentDate < now) {
        const paymentsUntilCutoff = loan.payments.filter(
            p => p.paymentType === 'principal' && new Date(p.date) <= currentDate
        );
        const principalPaidAtCutoff = paymentsUntilCutoff.reduce((acc, p) => acc + p.amount, 0);
        const remainingPrincipalAtCutoff = Math.max(0, loan.amount - principalPaidAtCutoff);

        if (remainingPrincipalAtCutoff <= 0.01) break;

        const monthInterest = remainingPrincipalAtCutoff * (loan.interestRate / 100);
        overdueInterest += monthInterest;

        breakdown.push({
            date: new Date(currentDate),
            principal: remainingPrincipalAtCutoff,
            interest: monthInterest
        });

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

/**
 * Derives whether a loan is fully paid from its actual payments, principal, interest, and mora.
 */
export const isLoanPaid = (loan: Loan): boolean => {
    return calculateLoanTotalDue(loan).remaining <= 0.01;
};

/**
 * Total principal still owed across all unpaid loans (active or overdue).
 */
export const calculatePrincipalOutstanding = (loans: Loan[]): number => {
    return loans
        .filter(l => !isLoanPaid(l))
        .reduce((total, loan) => {
            const principalPaid = loan.payments
                .filter(p => p.paymentType === 'principal')
                .reduce((acc, curr) => acc + curr.amount, 0);
            return total + Math.max(0, loan.amount - principalPaid);
        }, 0);
};

/**
 * Total remaining receivable across all unpaid loans (including base interest and mora).
 */
export const calculatePendingLoansAmount = (loans: Loan[]): number => {
    return loans
        .filter(l => !isLoanPaid(l))
        .reduce((acc, loan) => acc + calculateLoanTotalDue(loan).remaining, 0);
};

/**
 * Total receivable for activities, excluding tickets already sold OR returned.
 */
export const calculatePendingActivitiesAmount = (
    activities: Activity[],
    memberActivities: MemberActivity[]
): number => {
    return activities.reduce((total, activity) => {
        const relevantRecords = memberActivities.filter(ma => ma.activityId === activity.id);
        const pendingForActivity = relevantRecords.reduce((sum, ma) => {
            const pendingTickets = Math.max(0, activity.totalTicketsPerMember - ma.ticketsSold - ma.ticketsReturned);
            return sum + pendingTickets * activity.ticketPrice;
        }, 0);
        return total + pendingForActivity;
    }, 0);
};
