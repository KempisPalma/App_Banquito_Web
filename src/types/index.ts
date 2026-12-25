export interface Member {
    id: string;
    name: string;
    cedula?: string; // ID card number - optional but unique
    aliases?: string[]; // Multiple aliases/actions (e.g., ["Acción 1", "Acción 2"])
    phone?: string;
    active: boolean;
    joinedDate: string;
}

export interface WeeklyPayment {
    id: string;
    memberId: string;
    actionAlias?: string; // Which action/letra made this payment
    year: number;
    month: number; // 0-11
    week: number; // 1-5
    amount: number; // Usually 7
    date: string;
}

export interface MonthlyFee {
    id: string;
    memberId: string;
    actionAlias?: string; // Which action/letra paid this fee
    year: number;
    month: number;
    amount: number; // Usually 5
    date: string;
}

export interface Activity {
    id: string;
    name: string;
    date: string;
    description?: string;
    ticketPrice: number; // Price per ticket
    totalTicketsPerMember: number; // Usually 10
    investment?: number; // Cost to organize the activity
}

export interface MemberActivity {
    id: string;
    activityId: string;
    memberId: string;
    actionAlias?: string; // Specific action/alias for this activity record
    ticketsSold: number;
    ticketsReturned: number;
    amountPaid: number;
    fullyPaid: boolean;
}

export interface Loan {
    id: string;
    memberId?: string; // Optional if external
    actionAlias?: string; // Which action/letra took this loan (for members)
    clientName?: string; // For external borrowers
    borrowerType: 'member' | 'external';
    amount: number;
    interestRate: number; // Percentage
    startDate: string;
    endDate: string;
    status: 'active' | 'paid' | 'overdue';
    payments: LoanPayment[];
    // Accounting state
    pendingPrincipal: number;
    pendingInterest: number;
    lastPaymentDate?: string;
    nextDueDate?: string;
}

export interface LoanPayment {
    id: string;
    loanId: string;
    amount: number;
    paymentType: 'principal' | 'interest'; // Where the payment is applied
    date: string;
}

export type Permission = 'manage_payments' | 'manage_loans' | 'manage_activities' | 'manage_members' | 'view_reports' | 'admin';

export interface User {
    id: string;
    username: string;
    password?: string; // In a real app, this would be hashed. Here we might store it plain or simple hash for demo.
    name: string;
    role: 'admin' | 'user' | 'socio';
    memberId?: string; // Links user account to member record (for socio role)
    permissions: Permission[];
    active: boolean;
}

export interface Expense {
    id: string;
    description: string;
    category: string;
    amount: number;
    date: string;
    notes?: string;
}
