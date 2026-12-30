import express from 'express';
import cors from 'cors';
import { v4 as uuidv4 } from 'uuid';
import { supabase } from './supabase.js';

const app = express();
const PORT = process.env.PORT || 3001;

// Middleware
app.use(cors());
app.use(express.json({ limit: '10mb' }));

// Helper for error handling
const handleError = (res, error) => {
    console.error('API Error:', error);
    res.status(500).json({ success: false, error: error.message || 'Internal server error' });
};

// Fetch all rows from Supabase without hitting the default 1000-row PostgREST cap
const SUPABASE_PAGE_SIZE = 1000;
const fetchAllRows = async (buildQuery) => {
    const allRows = [];
    let from = 0;

    while (true) {
        const { data, error } = await buildQuery().range(from, from + SUPABASE_PAGE_SIZE - 1);
        if (error) throw error;
        if (!data || data.length === 0) break;

        allRows.push(...data);
        if (data.length < SUPABASE_PAGE_SIZE) break;
        from += SUPABASE_PAGE_SIZE;
    }

    return allRows;
};

// Shared row transformers (snake_case DB -> camelCase API)
const parseJsonArray = (val) => {
    if (Array.isArray(val)) return val;
    if (typeof val === 'string') {
        try { return JSON.parse(val); } catch { return []; }
    }
    return [];
};

const transformUser = (u) => ({
    id: u.id,
    username: u.username,
    password: u.password,
    name: u.name,
    role: u.role,
    memberId: u.member_id,
    permissions: parseJsonArray(u.permissions),
    active: u.active
});

const transformMember = (m) => ({
    id: m.id,
    name: m.name,
    cedula: m.cedula,
    aliases: parseJsonArray(m.aliases),
    phone: m.phone,
    active: m.active,
    joinedDate: m.joined_date
});

const transformWeeklyPayment = (p) => ({
    id: p.id,
    memberId: p.member_id,
    actionAlias: p.action_alias,
    year: p.year,
    month: p.month,
    week: p.week,
    amount: parseFloat(p.amount),
    date: p.date
});

const transformMonthlyFee = (f) => ({
    id: f.id,
    memberId: f.member_id,
    actionAlias: f.action_alias,
    year: f.year,
    month: f.month,
    amount: parseFloat(f.amount),
    date: f.date
});

const transformActivity = (a) => ({
    id: a.id,
    name: a.name,
    date: a.date,
    description: a.description,
    ticketPrice: parseFloat(a.ticket_price),
    totalTicketsPerMember: a.total_tickets_per_member,
    investment: a.investment ? parseFloat(a.investment) : null
});

const transformMemberActivity = (ma) => ({
    id: ma.id,
    activityId: ma.activity_id,
    memberId: ma.member_id,
    actionAlias: ma.action_alias,
    ticketsSold: ma.tickets_sold,
    ticketsReturned: ma.tickets_returned,
    amountPaid: parseFloat(ma.amount_paid),
    fullyPaid: ma.fully_paid
});

const transformLoan = (l) => ({
    id: l.id,
    memberId: l.member_id,
    actionAlias: l.action_alias,
    clientName: l.client_name,
    borrowerType: l.borrower_type,
    amount: parseFloat(l.amount),
    interestRate: parseFloat(l.interest_rate),
    startDate: l.start_date,
    endDate: l.end_date,
    status: l.status,
    pendingPrincipal: l.pending_principal !== null ? parseFloat(l.pending_principal) : parseFloat(l.amount),
    pendingInterest: l.pending_interest !== null ? parseFloat(l.pending_interest) : 0,
    lastPaymentDate: l.last_payment_date,
    nextDueDate: l.next_due_date,
    payments: l.loan_payments ? l.loan_payments.map(p => ({
        id: p.id,
        loanId: p.loan_id,
        amount: parseFloat(p.amount),
        paymentType: p.payment_type,
        date: p.date
    })) : []
});

const transformExpense = (e) => ({
    id: e.id,
    description: e.description,
    category: e.category || 'General',
    amount: parseFloat(e.amount),
    date: e.date,
    notes: e.notes || ''
});

const isMissingTableError = (err, tableName) => {
    const msg = `${err?.message || ''} ${err?.details || ''} ${err?.hint || ''}`.toLowerCase();
    return err?.code === 'PGRST205' || err?.code === '42P01' || (msg.includes(tableName) && (msg.includes('does not exist') || msg.includes('could not find') || msg.includes('schema cache')));
};

const fetchExpensesSafe = async () => {
    try {
        return await fetchAllRows(() => supabase.from('expenses').select('*').order('date', { ascending: false }));
    } catch (err) {
        if (isMissingTableError(err, 'expenses')) {
            console.warn('Tabla "expenses" aún no creada en Supabase; devolviendo [].');
            return [];
        }
        throw err;
    }
};

// Unified initial load endpoint (reduces 7 Vercel cold-start round-trips to 1)
app.get('/api/bootstrap', async (req, res) => {
    try {
        const [members, weeklyPayments, monthlyFees, activities, memberActivities, loans, users, expenses] = await Promise.all([
            fetchAllRows(() => supabase.from('members').select('*').order('joined_date', { ascending: true, nullsFirst: true })),
            fetchAllRows(() => supabase.from('weekly_payments').select('*')),
            fetchAllRows(() => supabase.from('monthly_fees').select('*')),
            fetchAllRows(() => supabase.from('activities').select('*')),
            fetchAllRows(() => supabase.from('member_activities').select('*')),
            fetchAllRows(() => supabase.from('loans').select('*, loan_payments (*)')),
            fetchAllRows(() => supabase.from('users').select('*')),
            fetchExpensesSafe()
        ]);

        res.set('Cache-Control', 'no-store');
        res.json({
            members: members.map(transformMember),
            weeklyPayments: weeklyPayments.map(transformWeeklyPayment),
            monthlyFees: monthlyFees.map(transformMonthlyFee),
            activities: activities.map(transformActivity),
            memberActivities: memberActivities.map(transformMemberActivity),
            loans: loans.map(transformLoan),
            users: users.map(transformUser),
            expenses: expenses.map(transformExpense)
        });
    } catch (err) {
        handleError(res, err);
    }
});

// ==================== AUTH ROUTES ====================

// Login
app.post('/api/auth/login', async (req, res) => {
    const { username, password } = req.body;
    try {
        const { data: user, error } = await supabase
            .from('users')
            .select('*')
            .eq('username', username)
            .eq('password', password) // Note: In production use hashed passwords and comparing hashes
            .eq('active', true)
            .single();

        if (error || !user) {
            return res.status(401).json({ success: false, error: 'Credenciales inválidas' });
        }

        // Transform to camelCase and fix JSON fields
        const transformedUser = {
            id: user.id,
            username: user.username,
            password: user.password,
            name: user.name,
            role: user.role,
            memberId: user.member_id,
            permissions: typeof user.permissions === 'string'
                ? ((() => { try { return JSON.parse(user.permissions); } catch (e) { return []; } })())
                : (user.permissions || []),
            active: user.active
        };

        res.json({ success: true, user: transformedUser });
    } catch (err) {
        handleError(res, err);
    }
});

// Register member
app.post('/api/auth/register', async (req, res) => {
    const { cedula, username, password } = req.body;

    try {
        const { data: member, error: memberError } = await supabase
            .from('members')
            .select('*')
            .eq('cedula', cedula)
            .single();

        if (memberError || !member) {
            return res.status(400).json({ success: false, error: 'No se encontró un socio registrado con esta cédula' });
        }

        // Check if user exists for this member
        const { data: existingUserForMember } = await supabase
            .from('users')
            .select('id')
            .eq('member_id', member.id)
            .maybeSingle();

        if (existingUserForMember) {
            return res.status(400).json({ success: false, error: 'Este socio ya tiene una cuenta creada' });
        }

        // Check username
        const { data: existingUsername } = await supabase
            .from('users')
            .select('id')
            .eq('username', username)
            .maybeSingle();

        if (existingUsername) {
            return res.status(400).json({ success: false, error: 'Este nombre de usuario ya está en uso' });
        }

        const id = uuidv4();
        const { error: insertError } = await supabase
            .from('users')
            .insert({
                id,
                username,
                password,
                name: member.name,
                role: 'socio',
                member_id: member.id,
                permissions: [],
                active: true
            });

        if (insertError) throw insertError;

        res.json({ success: true });
    } catch (err) {
        handleError(res, err);
    }
});

// ==================== USER ROUTES ====================

app.get('/api/users', async (req, res) => {
    try {
        const users = await fetchAllRows(() => supabase.from('users').select('*'));
        res.json(users.map(transformUser));
    } catch (err) {
        handleError(res, err);
    }
});

app.post('/api/users', async (req, res) => {
    const { username, password, name, role, memberId, permissions, active } = req.body;

    // Validation: Socio must have a memberId
    if (role === 'socio' && !memberId) {
        return res.status(400).json({ success: false, error: 'Para usuarios con rol Socio, es obligatorio vincular un socio existente.' });
    }

    const id = uuidv4();
    try {
        const { error } = await supabase
            .from('users')
            .insert({
                id,
                username,
                password,
                name,
                role,
                member_id: memberId || null,
                permissions: permissions || [],
                active: active ? true : false
            });

        if (error) throw error;
        res.json({ id, username, password, name, role, memberId, permissions, active });
    } catch (err) {
        handleError(res, err);
    }
});

app.put('/api/users/:id', async (req, res) => {
    const { id } = req.params;
    const { username, password, name, role, memberId, permissions, active } = req.body;

    // Validation
    if (role === 'socio' && !memberId) {
        return res.status(400).json({ success: false, error: 'Para usuarios con rol Socio, es obligatorio vincular un socio existente.' });
    }

    try {
        const { error } = await supabase
            .from('users')
            .update({
                username,
                password,
                name,
                role,
                member_id: memberId || null,
                permissions: permissions || [],
                active: active ? true : false
            })
            .eq('id', id);

        if (error) throw error;
        res.json({ success: true });
    } catch (err) {
        handleError(res, err);
    }
});

app.delete('/api/users/:id', async (req, res) => {
    try {
        const { error } = await supabase.from('users').delete().eq('id', req.params.id);
        if (error) throw error;
        res.json({ success: true });
    } catch (err) {
        handleError(res, err);
    }
});

// ==================== USER SETTINGS ROUTES ====================

app.get('/api/settings/:userId', async (req, res) => {
    try {
        const { data: settings, error } = await supabase
            .from('user_settings')
            .select('setting_key, setting_value')
            .eq('user_id', req.params.userId);

        if (error) throw error;

        const result = {};
        settings.forEach(s => result[s.setting_key] = s.setting_value);
        res.json(result);
    } catch (err) {
        handleError(res, err);
    }
});

app.put('/api/settings/:userId', async (req, res) => {
    const { userId } = req.params;
    const settings = req.body;

    try {
        const upserts = Object.entries(settings).map(([key, value]) => ({
            user_id: userId,
            setting_key: key,
            setting_value: value
        }));

        // Upsert needs to know the constraint to match on. 
        // Supabase upsert: if primary key or unique constraint matches.
        // We have UNIQUE(user_id, setting_key).
        if (upserts.length > 0) {
            const { error } = await supabase
                .from('user_settings')
                .upsert(upserts, { onConflict: 'user_id, setting_key' });

            if (error) throw error;
        }

        res.json({ success: true });
    } catch (err) {
        handleError(res, err);
    }
});

// ==================== MEMBER ROUTES ====================

app.get('/api/members', async (req, res) => {
    try {
        const members = await fetchAllRows(() =>
            supabase.from('members').select('*').order('joined_date', { ascending: true, nullsFirst: true })
        );
        res.json(members.map(transformMember));
    } catch (err) {
        handleError(res, err);
    }
});

app.post('/api/members', async (req, res) => {
    const { name, cedula, aliases, phone, active, joinedDate } = req.body;



    const id = uuidv4();
    // Use provided joinedDate or default to current date
    const finalJoinedDate = joinedDate || new Date().toISOString();

    try {
        // Insert Member
        const { error } = await supabase

            .from('members')
            .insert({
                id,
                name,
                cedula: cedula || null,
                aliases: aliases || [],
                phone: phone || null,
                active: active ? true : false,
                joined_date: finalJoinedDate
            });

        if (error) throw error;

        // Initialize Activities for new member
        const { data: activities } = await supabase.from('activities').select('id');

        if (activities && activities.length > 0) {
            const identities = (aliases && aliases.length > 0)
                ? aliases.map(alias => ({ memberId: id, actionAlias: alias }))
                : [{ memberId: id, actionAlias: null }];

            const memberActivities = [];
            activities.forEach(activity => {
                identities.forEach(identity => {
                    memberActivities.push({
                        id: uuidv4(),
                        activity_id: activity.id,
                        member_id: id,
                        action_alias: identity.actionAlias,
                        tickets_sold: 0,
                        tickets_returned: 0,
                        amount_paid: 0,
                        fully_paid: false
                    });
                });
            });

            if (memberActivities.length > 0) {
                await supabase.from('member_activities').insert(memberActivities);
            }
        }

        res.json({ id, name, cedula, aliases, phone, active, joinedDate });
    } catch (err) {
        handleError(res, err);
    }
});

app.put('/api/members/:id', async (req, res) => {
    const { id } = req.params;
    const { name, cedula, aliases, phone, active, joinedDate } = req.body;
    try {
        const updateData = {
            name,
            cedula: cedula || null,
            aliases: aliases || [],
            phone: phone || null,
            active: active ? true : false
        };

        // Only update joined_date if provided
        if (joinedDate) {
            updateData.joined_date = joinedDate;
        }

        const { error } = await supabase
            .from('members')
            .update(updateData)
            .eq('id', id);

        if (error) throw error;

        // Sync activities for any new aliases/actions
        const { data: allActivities } = await supabase.from('activities').select('id');
        const { data: existingMas, error: fetchError } = await supabase.from('member_activities')
            .select('id, activity_id, action_alias')
            .eq('member_id', id);

        if (fetchError) console.error("Error fetching existing MAs:", fetchError);

        if (allActivities) {

            const identities = (aliases && aliases.length > 0)
                ? aliases.map(alias => ({ memberId: id, actionAlias: alias }))
                : [{ memberId: id, actionAlias: null }];

            const toInsert = [];

            allActivities.forEach(activity => {
                identities.forEach(identity => {
                    const exists = existingMas?.some(ma =>
                        ma.activity_id === activity.id &&
                        ma.action_alias === identity.actionAlias
                    );

                    if (!exists) {
                        console.log(`Adding new activity participation: ActID=${activity.id}, Alias=${identity.actionAlias}`);
                        toInsert.push({
                            id: uuidv4(),
                            activity_id: activity.id,
                            member_id: id,
                            action_alias: identity.actionAlias,
                            tickets_sold: 0,
                            tickets_returned: 0,
                            amount_paid: 0,
                            fully_paid: false
                        });
                    }
                });
            });

            if (toInsert.length > 0) {
                console.log("Inserting new MAs:", toInsert.length);
                const { error: insertError } = await supabase.from('member_activities').insert(toInsert);
                if (insertError) console.error("Error inserting MAs:", insertError);
            } else {
                console.log("No new MAs to insert.");
            }

            // identify aliases to remove and delete them
            if (existingMas) {
                const toDeleteIds = existingMas
                    .filter(ma => {
                        // We want to DELETE if the alias is NOT in the new identities list
                        const foundInNew = identities.some(i => i.actionAlias === ma.action_alias);
                        return !foundInNew;
                    })
                    .map(ma => ma.id);

                if (toDeleteIds.length > 0) {
                    console.log("Deleting removed MAs count:", toDeleteIds.length, toDeleteIds);
                    const { error: delError } = await supabase
                        .from('member_activities')
                        .delete()
                        .in('id', toDeleteIds);

                    if (delError) console.error("Error deleting MAs:", delError);
                }
            }
        }

        res.json({ success: true });
    } catch (err) {
        handleError(res, err);
    }
});

app.delete('/api/members/:id', async (req, res) => {
    try {
        const { id } = req.params;

        // 1. Delete Weekly Payments
        const { error: err1 } = await supabase.from('weekly_payments').delete().eq('member_id', id);
        if (err1) console.error('Error deleting weekly_payments:', err1);

        // 2. Delete Monthly Fees
        const { error: err2 } = await supabase.from('monthly_fees').delete().eq('member_id', id);
        if (err2) console.error('Error deleting monthly_fees:', err2);

        // 3. Delete Member Activities
        const { error: err3 } = await supabase.from('member_activities').delete().eq('member_id', id);
        if (err3) console.error('Error deleting member_activities:', err3);

        // 4. Delete Loans and Loan Payments
        // First get loans to delete their payments
        const { data: loans } = await supabase.from('loans').select('id').eq('member_id', id);
        if (loans && loans.length > 0) {
            const loanIds = loans.map(l => l.id);
            if (loanIds.length > 0) {
                const { error: errPay } = await supabase.from('loan_payments').delete().in('loan_id', loanIds);
                if (errPay) console.error('Error deleting loan_payments:', errPay);
            }
            const { error: errLoan } = await supabase.from('loans').delete().eq('member_id', id);
            if (errLoan) console.error('Error deleting loans:', errLoan);
        }

        // 5. Delete Users
        const { error: errUser } = await supabase.from('users').delete().eq('member_id', id);
        if (errUser) console.error('Error deleting users:', errUser);

        // 6. Delete Settings? (user_settings depends on users, cascading there might work if users deleted, but good to be safe if user table has cascade on delete for settings, otherwise manual)
        // Check schema: user_settings REFERENCES users(id) ON DELETE CASCADE. So deleting users is enough.

        // 7. Finally Delete Member
        const { error } = await supabase.from('members').delete().eq('id', id);
        if (error) throw error;

        res.json({ success: true });
    } catch (err) {
        handleError(res, err);
    }
});

// ==================== WEEKLY PAYMENTS ROUTES ====================

app.get('/api/payments/weekly', async (req, res) => {
    try {
        const payments = await fetchAllRows(() => supabase.from('weekly_payments').select('*'));
        res.json(payments.map(transformWeeklyPayment));
    } catch (err) {
        handleError(res, err);
    }
});

app.post('/api/payments/weekly', async (req, res) => {
    const { memberId, actionAlias, year, month, week, amount } = req.body;

    try {
        // Attempt insert, check if exists via unique constraint logic in logic or upsert
        // Since we want to toggle between insert/update, explicit check is safer or upsert

        // Let's use upsert with ON CONFLICT logic if supabase supports checking "member_id, action_alias, year, month, week"
        // But action_alias can be NULL. Unique constraints with NULLs in Postgres are tricky (NULL != NULL).
        // However, Supabase (Postgres 15+) supports NULLs not distinct in unique indexes if defined that way.
        // Our schema: UNIQUE(member_id, action_alias, year, month, week). By default NULLs are distinct.
        // So multiple rows with NULL action_alias could exist if we aren't careful? 
        // Standard SQL: UNIQUE allows multiple NULLs.
        // In our case, we probably want only one.

        // Strategy: Query first.
        let query = supabase
            .from('weekly_payments')
            .select('id')
            .eq('member_id', memberId)
            .eq('year', year)
            .eq('month', month)
            .eq('week', week);

        if (actionAlias) {
            query = query.eq('action_alias', actionAlias);
        } else {
            query = query.is('action_alias', null);
        }

        const { data: existing } = await query.maybeSingle();

        if (existing) {
            const { error } = await supabase
                .from('weekly_payments')
                .update({ amount, date: new Date().toISOString() })
                .eq('id', existing.id);
            if (error) throw error;
            res.json({ id: existing.id, updated: true });
        } else {
            const id = uuidv4();
            const { error } = await supabase
                .from('weekly_payments')
                .insert({
                    id,
                    member_id: memberId,
                    action_alias: actionAlias || null,
                    year,
                    month,
                    week,
                    amount,
                    date: new Date().toISOString()
                });
            if (error) throw error;
            res.json({ id, created: true });
        }
    } catch (err) {
        handleError(res, err);
    }
});

// ==================== MONTHLY FEES ROUTES ====================

app.get('/api/payments/monthly', async (req, res) => {
    try {
        const fees = await fetchAllRows(() => supabase.from('monthly_fees').select('*'));
        res.json(fees.map(transformMonthlyFee));
    } catch (err) {
        handleError(res, err);
    }
});

app.post('/api/payments/monthly', async (req, res) => {
    const { memberId, actionAlias, year, month, amount } = req.body;

    try {
        let query = supabase
            .from('monthly_fees')
            .select('id')
            .eq('member_id', memberId)
            .eq('year', year)
            .eq('month', month);

        if (actionAlias) {
            query = query.eq('action_alias', actionAlias);
        } else {
            query = query.is('action_alias', null);
        }

        const { data: existing } = await query.maybeSingle();

        if (existing) {
            const { error } = await supabase
                .from('monthly_fees')
                .update({ amount, date: new Date().toISOString() })
                .eq('id', existing.id);
            if (error) throw error;
            res.json({ id: existing.id, updated: true });
        } else {
            const id = uuidv4();
            const { error } = await supabase
                .from('monthly_fees')
                .insert({
                    id,
                    member_id: memberId,
                    action_alias: actionAlias || null,
                    year,
                    month,
                    amount,
                    date: new Date().toISOString()
                });
            if (error) throw error;
            res.json({ id, created: true });
        }
    } catch (err) {
        handleError(res, err);
    }
});

// ==================== ACTIVITIES ROUTES ====================

app.get('/api/activities', async (req, res) => {
    try {
        const activities = await fetchAllRows(() => supabase.from('activities').select('*'));
        res.json(activities.map(transformActivity));
    } catch (err) {
        handleError(res, err);
    }
});

app.post('/api/activities', async (req, res) => {
    const { name, date, description, ticketPrice, totalTicketsPerMember, investment } = req.body;
    const id = uuidv4();

    try {
        const { error } = await supabase
            .from('activities')
            .insert({
                id,
                name,
                date,
                description: description || null,
                ticket_price: ticketPrice,
                total_tickets_per_member: totalTicketsPerMember || 10,
                investment: investment || null
            });

        if (error) throw error;

        // Initialize member participation
        const { data: members } = await supabase.from('members').select('id, aliases');

        if (members && members.length > 0) {
            const memberActivities = [];
            members.forEach(member => {
                let aliases = member.aliases || [];
                if (typeof aliases === 'string') {
                    try { aliases = JSON.parse(aliases); } catch (e) { aliases = []; }
                }

                const identities = aliases.length > 0
                    ? aliases.map(alias => ({ memberId: member.id, actionAlias: alias }))
                    : [{ memberId: member.id, actionAlias: null }];

                identities.forEach(identity => {
                    memberActivities.push({
                        id: uuidv4(),
                        activity_id: id,
                        member_id: member.id,
                        action_alias: identity.actionAlias,
                        tickets_sold: 0,
                        tickets_returned: 0,
                        amount_paid: 0,
                        fully_paid: false
                    });
                });
            });

            if (memberActivities.length > 0) {
                await supabase.from('member_activities').insert(memberActivities);
            }
        }

        res.json({ id, name, date, description, ticketPrice, totalTicketsPerMember, investment });
    } catch (err) {
        handleError(res, err);
    }
});

app.put('/api/activities/:id', async (req, res) => {
    const { id } = req.params;
    const { name, date, description, ticketPrice, totalTicketsPerMember, investment } = req.body;
    try {
        const { error } = await supabase
            .from('activities')
            .update({
                name,
                date,
                description: description || null,
                ticket_price: ticketPrice,
                total_tickets_per_member: totalTicketsPerMember || 10,
                investment: investment || null
            })
            .eq('id', id);

        if (error) throw error;
        res.json({ success: true });
    } catch (err) {
        handleError(res, err);
    }
});

app.delete('/api/activities/:id', async (req, res) => {
    try {
        // Cascade delete should handle member_activities, but let's be safe if not configured in DB (my schema said ON DELETE CASCADE)
        // Check schema.sql: "activity_id TEXT REFERENCES activities(id) ON DELETE CASCADE" -> Yes.
        const { error } = await supabase.from('activities').delete().eq('id', req.params.id);
        if (error) throw error;
        res.json({ success: true });
    } catch (err) {
        handleError(res, err);
    }
});

// ==================== MEMBER ACTIVITIES ROUTES ====================

app.get('/api/member-activities', async (req, res) => {
    try {
        const mas = await fetchAllRows(() => supabase.from('member_activities').select('*'));
        res.json(mas.map(transformMemberActivity));
    } catch (err) {
        handleError(res, err);
    }
});

app.put('/api/member-activities/:id', async (req, res) => {
    const { id } = req.params;
    const { ticketsSold, ticketsReturned, amountPaid, fullyPaid } = req.body;
    try {
        const { error } = await supabase
            .from('member_activities')
            .update({
                tickets_sold: ticketsSold,
                tickets_returned: ticketsReturned,
                amount_paid: amountPaid,
                fully_paid: fullyPaid ? true : false
            })
            .eq('id', id);

        if (error) throw error;
        res.json({ success: true });
    } catch (err) {
        handleError(res, err);
    }
});

// ==================== LOANS ROUTES ====================

app.get('/api/loans', async (req, res) => {
    try {
        const loans = await fetchAllRows(() =>
            supabase.from('loans').select(`
                *,
                loan_payments (*)
            `)
        );
        res.json(loans.map(transformLoan));
    } catch (err) {
        handleError(res, err);
    }
});

app.post('/api/loans', async (req, res) => {
    const { memberId, actionAlias, clientName, borrowerType, amount, interestRate, startDate, endDate, status } = req.body;
    const id = uuidv4();

    try {
        const pendingInterest = amount * (interestRate / 100);
        const { error } = await supabase
            .from('loans')
            .insert({
                id,
                member_id: memberId || null,
                action_alias: actionAlias || null,
                client_name: clientName || null,
                borrower_type: borrowerType,
                amount,
                interest_rate: interestRate,
                start_date: startDate,
                end_date: endDate,
                status: status || 'active',
                pending_principal: amount,
                pending_interest: pendingInterest,
                next_due_date: endDate
            });

        if (error) throw error;
        res.json({ id, memberId, actionAlias, clientName, borrowerType, amount, interestRate, startDate, endDate, status: status || 'active', payments: [] });
    } catch (err) {
        handleError(res, err);
    }
});

app.put('/api/loans/:id', async (req, res) => {
    const { id } = req.params;
    const { memberId, actionAlias, clientName, borrowerType, amount, interestRate, startDate, endDate, status } = req.body;
    try {
        let nextStatus = status;
        if (!nextStatus) {
            const { data: payments } = await supabase.from('loan_payments').select('*').eq('loan_id', id);
            nextStatus = computeLoanStatusFromPayments(
                { amount, interest_rate: interestRate, end_date: endDate },
                payments || []
            );
        }

        const { error } = await supabase
            .from('loans')
            .update({
                member_id: memberId || null,
                action_alias: actionAlias || null,
                client_name: clientName || null,
                borrower_type: borrowerType,
                amount,
                interest_rate: interestRate,
                start_date: startDate,
                end_date: endDate,
                status: nextStatus
            })
            .eq('id', id);

        if (error) throw error;
        res.json({ success: true, status: nextStatus });
    } catch (err) {
        handleError(res, err);
    }
});

app.delete('/api/loans/:id', async (req, res) => {
    try {
        const { error } = await supabase.from('loans').delete().eq('id', req.params.id);
        if (error) throw error;
        res.json({ success: true });
    } catch (err) {
        handleError(res, err);
    }
});

// Helper to calculate total due, pending balances, and status from persisted loan_payments
const computeLoanStateFromPayments = (loanObj, paymentsList) => {
    const now = new Date();
    const interestRate = parseFloat(loanObj.interest_rate) || 0;
    const amountOriginal = parseFloat(loanObj.amount) || 0;
    const baseInterest = amountOriginal * (interestRate / 100);

    let overdueInterest = 0;
    if (loanObj.end_date) {
        const [year, month, day] = String(loanObj.end_date).split('T')[0].split('-');
        const endDate = new Date(Number(year), Number(month) - 1, Number(day), 23, 59, 59, 999);

        if (!isNaN(endDate.getTime()) && now > endDate) {
            const currentDate = new Date(endDate);
            while (currentDate < now) {
                const paymentsUntilCutoff = paymentsList.filter(p =>
                    p.payment_type === 'principal' && new Date(p.date) <= currentDate
                );
                const principalPaidAtCutoff = paymentsUntilCutoff.reduce((acc, p) => acc + parseFloat(p.amount), 0);
                const remainingPrincipal = Math.max(0, amountOriginal - principalPaidAtCutoff);

                if (remainingPrincipal <= 0.01) break;

                overdueInterest += remainingPrincipal * (interestRate / 100);
                currentDate.setMonth(currentDate.getMonth() + 1);
            }
        }
    }

    const totalInterest = baseInterest + overdueInterest;
    const totalDue = amountOriginal + totalInterest;
    const principalPaid = paymentsList
        .filter(p => p.payment_type === 'principal')
        .reduce((acc, p) => acc + parseFloat(p.amount), 0);
    const interestPaid = paymentsList
        .filter(p => p.payment_type === 'interest')
        .reduce((acc, p) => acc + parseFloat(p.amount), 0);
    const totalPaid = principalPaid + interestPaid;
    const remaining = Math.max(0, totalDue - totalPaid);

    return {
        status: remaining <= 0.01 ? 'paid' : 'active',
        pendingPrincipal: Math.max(0, amountOriginal - principalPaid),
        pendingInterest: Math.max(0, totalInterest - interestPaid)
    };
};

const computeLoanStatusFromPayments = (loanObj, paymentsList) => {
    return computeLoanStateFromPayments(loanObj, paymentsList).status;
};

// Loan payments
app.post('/api/loans/:id/payments', async (req, res) => {
    const { id } = req.params;
    const { amount, paymentType, date } = req.body;
    const paymentId = uuidv4();
    const paymentDate = date || new Date().toISOString();

    try {
        // 1. Get current loan state
        const { data: loan, error: fetchError } = await supabase
            .from('loans')
            .select('*')
            .eq('id', id)
            .single();

        if (fetchError || !loan) throw new Error('Loan not found');

        // 2. Insert Payment
        const { error: insertError } = await supabase
            .from('loan_payments')
            .insert({
                id: paymentId,
                loan_id: id,
                amount,
                payment_type: paymentType,
                date: paymentDate
            });

        if (insertError) throw insertError;

        // 3. Fetch all payments (which already includes the newly inserted payment) and recompute state
        const { data: allPayments, error: historyError } = await supabase
            .from('loan_payments')
            .select('*')
            .eq('loan_id', id);

        if (historyError) throw historyError;

        const loanState = computeLoanStateFromPayments(loan, allPayments || []);

        const paymentDateObj = new Date(paymentDate);
        const nextDueDateObj = new Date(paymentDateObj);
        nextDueDateObj.setMonth(nextDueDateObj.getMonth() + 1);

        const { error: updateError } = await supabase
            .from('loans')
            .update({
                pending_principal: loanState.pendingPrincipal,
                pending_interest: loanState.pendingInterest,
                last_payment_date: paymentDate,
                next_due_date: nextDueDateObj.toISOString(),
                status: loanState.status
            })
            .eq('id', id);

        if (updateError) throw updateError;

        res.json({ id: paymentId, loanId: id, amount, paymentType, date: paymentDate });
    } catch (err) {
        handleError(res, err);
    }
});

app.put('/api/loans/:loanId/payments/:paymentId', async (req, res) => {
    const { loanId, paymentId } = req.params;
    const { amount, paymentType, date } = req.body;

    try {
        const { error: updatePaymentError } = await supabase
            .from('loan_payments')
            .update({ amount, payment_type: paymentType, date })
            .eq('id', paymentId);

        if (updatePaymentError) throw updatePaymentError;

        const { data: loan, error: loanError } = await supabase.from('loans').select('*').eq('id', loanId).single();
        if (loanError) throw loanError;
        const { data: payments, error: paymentsError } = await supabase.from('loan_payments').select('*').eq('loan_id', loanId);
        if (paymentsError) throw paymentsError;

        const loanState = computeLoanStateFromPayments(loan, payments || []);

        const { error: updateLoanError } = await supabase
            .from('loans')
            .update({
                status: loanState.status,
                pending_principal: loanState.pendingPrincipal,
                pending_interest: loanState.pendingInterest
            })
            .eq('id', loanId);

        if (updateLoanError) throw updateLoanError;

        res.json({ success: true });
    } catch (err) {
        handleError(res, err);
    }
});

app.delete('/api/loans/:loanId/payments/:paymentId', async (req, res) => {
    const { loanId, paymentId } = req.params;

    try {
        const { error: deleteError } = await supabase.from('loan_payments').delete().eq('id', paymentId);
        if (deleteError) throw deleteError;

        const { data: loan, error: loanError } = await supabase.from('loans').select('*').eq('id', loanId).single();
        if (loanError) throw loanError;
        const { data: payments, error: paymentsError } = await supabase.from('loan_payments').select('*').eq('loan_id', loanId);
        if (paymentsError) throw paymentsError;

        const loanState = computeLoanStateFromPayments(loan, payments || []);

        const { error: updateLoanError } = await supabase
            .from('loans')
            .update({
                status: loanState.status,
                pending_principal: loanState.pendingPrincipal,
                pending_interest: loanState.pendingInterest
            })
            .eq('id', loanId);

        if (updateLoanError) throw updateLoanError;

        res.json({ success: true });
    } catch (err) {
        handleError(res, err);
    }
});

// Remove old migrate endpoint or replace with a status check
app.get('/api/health', async (req, res) => {
    try {
        // Test database connection
        const { count, error } = await supabase.from('users').select('*', { count: 'exact', head: true });

        res.json({
            status: 'ok',
            environment: process.env.NODE_ENV,
            supabase_config: {
                url_configured: !!process.env.SUPABASE_URL,
                key_configured: !!process.env.SUPABASE_KEY,
                key_start: process.env.SUPABASE_KEY ? process.env.SUPABASE_KEY.substring(0, 5) + '...' : 'none'
            },
            db_connection: error ? 'failed' : 'success',
            user_count: count,
            db_error: error ? error.message : null
        });
    } catch (err) {
        res.status(500).json({
            status: 'server_error',
            message: err.message,
            stack: process.env.NODE_ENV === 'development' ? err.stack : undefined
        });
    }
});

// ==================== EXPENSES ROUTES ====================

app.get('/api/expenses', async (req, res) => {
    try {
        const expenses = await fetchExpensesSafe();
        res.json(expenses.map(transformExpense));
    } catch (err) {
        handleError(res, err);
    }
});

app.post('/api/expenses', async (req, res) => {
    const { description, category, amount, date, notes } = req.body;
    const parsedAmount = Number(amount);

    if (!description || !String(description).trim() || !Number.isFinite(parsedAmount) || parsedAmount <= 0) {
        return res.status(400).json({ success: false, error: 'Descripción y monto mayor a 0 son obligatorios.' });
    }

    const id = uuidv4();
    const finalDate = date || new Date().toISOString();
    const cleanDesc = String(description).trim();
    const cleanCategory = category ? String(category).trim() : 'General';
    const cleanNotes = notes ? String(notes).trim() : null;

    try {
        const { error } = await supabase
            .from('expenses')
            .insert({
                id,
                description: cleanDesc,
                category: cleanCategory,
                amount: parsedAmount,
                date: finalDate,
                notes: cleanNotes
            });

        if (error) {
            if (isMissingTableError(error, 'expenses')) {
                return res.status(503).json({
                    success: false,
                    error: 'La tabla "expenses" aún no existe en Supabase. Ejecuta el SQL de creación de tabla para guardar gastos.'
                });
            }
            throw error;
        }

        res.json({
            id,
            description: cleanDesc,
            category: cleanCategory,
            amount: parsedAmount,
            date: finalDate,
            notes: cleanNotes || ''
        });
    } catch (err) {
        handleError(res, err);
    }
});

app.put('/api/expenses/:id', async (req, res) => {
    const { id } = req.params;
    const { description, category, amount, date, notes } = req.body;
    const parsedAmount = Number(amount);

    if (!description || !String(description).trim() || !Number.isFinite(parsedAmount) || parsedAmount <= 0) {
        return res.status(400).json({ success: false, error: 'Descripción y monto mayor a 0 son obligatorios.' });
    }

    try {
        const { error } = await supabase
            .from('expenses')
            .update({
                description: String(description).trim(),
                category: category ? String(category).trim() : 'General',
                amount: parsedAmount,
                date: date || new Date().toISOString(),
                notes: notes ? String(notes).trim() : null
            })
            .eq('id', id);

        if (error) {
            if (isMissingTableError(error, 'expenses')) {
                return res.status(503).json({
                    success: false,
                    error: 'La tabla "expenses" aún no existe en Supabase.'
                });
            }
            throw error;
        }

        res.json({ success: true });
    } catch (err) {
        handleError(res, err);
    }
});

app.delete('/api/expenses/:id', async (req, res) => {
    try {
        const { error } = await supabase.from('expenses').delete().eq('id', req.params.id);
        if (error) {
            if (isMissingTableError(error, 'expenses')) {
                return res.status(503).json({
                    success: false,
                    error: 'La tabla "expenses" aún no existe en Supabase.'
                });
            }
            throw error;
        }
        res.json({ success: true });
    } catch (err) {
        handleError(res, err);
    }
});

// ==================== ADMIN MIGRATION / IMPORT ROUTES ====================

const UPSERT_CHUNK_SIZE = 500;

const upsertInChunks = async (table, rows, options) => {
    for (let i = 0; i < rows.length; i += UPSERT_CHUNK_SIZE) {
        const chunk = rows.slice(i, i + UPSERT_CHUNK_SIZE);
        const { error } = options
            ? await supabase.from(table).upsert(chunk, options)
            : await supabase.from(table).upsert(chunk);
        if (error) throw error;
    }
};

const pruneMissingRows = async (table, keepIds, { ignoreMissing = false, protectedIds = null } = {}) => {
    let existing = [];
    try {
        existing = await fetchAllRows(() => supabase.from(table).select('id'));
    } catch (err) {
        if (ignoreMissing && isMissingTableError(err, table)) {
            return;
        }
        throw err;
    }

    const keepSet = new Set(keepIds);
    const toDelete = existing
        .map(row => row.id)
        .filter(id => !keepSet.has(id) && (!protectedIds || !protectedIds.has(id)));

    for (let i = 0; i < toDelete.length; i += UPSERT_CHUNK_SIZE) {
        const chunk = toDelete.slice(i, i + UPSERT_CHUNK_SIZE);
        const { error } = await supabase.from(table).delete().in('id', chunk);
        if (error) throw error;
    }
};

app.post('/api/admin/import', async (req, res) => {
    const body = req.body;
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
        return res.status(400).json({ success: false, error: 'El archivo JSON no contiene un objeto de respaldo válido.' });
    }

    const { members, users, activities, loans, weeklyPayments, monthlyFees, memberActivities, expenses } = body;
    const collections = { members, users, activities, loans, weeklyPayments, monthlyFees, memberActivities, expenses };

    for (const [key, val] of Object.entries(collections)) {
        if (val !== undefined && !Array.isArray(val)) {
            return res.status(400).json({ success: false, error: `Formato inválido en "${key}": se esperaba una lista.` });
        }
    }

    const hasAnyCollection = Object.values(collections).some(Array.isArray);
    if (!hasAnyCollection) {
        return res.status(400).json({ success: false, error: 'El archivo JSON no contiene datos reconocibles de Banquito.' });
    }

    try {
        // 1. Upsert parent collections first
        if (Array.isArray(members) && members.length > 0) {
            const membersToUpsert = members.map(m => ({
                id: m.id,
                name: m.name,
                cedula: m.cedula ?? null,
                aliases: typeof m.aliases === 'string' ? parseJsonArray(m.aliases) : (m.aliases || []),
                phone: m.phone ?? null,
                active: m.active !== undefined ? m.active : true,
                joined_date: m.joinedDate || m.joined_date || new Date().toISOString()
            }));
            await upsertInChunks('members', membersToUpsert);
        }

        if (Array.isArray(users) && users.length > 0) {
            const usersToUpsert = users
                .filter(u => u && u.id && u.username && u.password)
                .map(u => ({
                    id: u.id,
                    username: u.username,
                    password: u.password,
                    name: u.name ?? u.username,
                    role: u.role || 'user',
                    member_id: u.memberId ?? u.member_id ?? null,
                    permissions: typeof u.permissions === 'string' ? parseJsonArray(u.permissions) : (u.permissions || []),
                    active: u.active !== undefined ? u.active : true
                }));
            if (usersToUpsert.length > 0) {
                await upsertInChunks('users', usersToUpsert);
            }
        }

        if (Array.isArray(activities) && activities.length > 0) {
            const activitiesToUpsert = activities.map(a => ({
                id: a.id,
                name: a.name,
                date: a.date,
                description: a.description ?? '',
                ticket_price: a.ticketPrice ?? a.ticket_price ?? 0,
                total_tickets_per_member: a.totalTicketsPerMember ?? a.total_tickets_per_member ?? 10,
                investment: a.investment ?? null
            }));
            await upsertInChunks('activities', activitiesToUpsert);
        }

        if (Array.isArray(loans) && loans.length > 0) {
            const loansToUpsert = loans.map(l => ({
                id: l.id,
                member_id: l.memberId ?? l.member_id ?? null,
                action_alias: l.actionAlias ?? l.action_alias ?? null,
                client_name: l.clientName ?? l.client_name ?? null,
                borrower_type: l.borrowerType ?? l.borrower_type ?? 'member',
                amount: l.amount ?? 0,
                interest_rate: l.interestRate ?? l.interest_rate ?? 0,
                start_date: l.startDate ?? l.start_date,
                end_date: l.endDate ?? l.end_date,
                status: l.status || 'active',
                pending_principal: l.pendingPrincipal ?? l.pending_principal ?? l.amount ?? 0,
                pending_interest: l.pendingInterest ?? l.pending_interest ?? 0,
                last_payment_date: l.lastPaymentDate ?? l.last_payment_date ?? null,
                next_due_date: l.nextDueDate ?? l.next_due_date ?? null
            }));
            await upsertInChunks('loans', loansToUpsert);
        }

        // 2. Sync child collections (prune obsolete IDs first to prevent UNIQUE constraint collisions)
        if (Array.isArray(loans)) {
            const allLoanPayments = [];
            loans.forEach(l => {
                if (Array.isArray(l.payments) && l.payments.length > 0) {
                    l.payments.forEach(p => {
                        if (p && p.id) {
                            allLoanPayments.push({
                                id: p.id,
                                loan_id: p.loanId ?? p.loan_id ?? l.id,
                                amount: p.amount ?? 0,
                                payment_type: p.paymentType ?? p.payment_type ?? 'principal',
                                date: p.date
                            });
                        }
                    });
                }
            });
            await pruneMissingRows('loan_payments', allLoanPayments.map(p => p.id));
            if (allLoanPayments.length > 0) {
                await upsertInChunks('loan_payments', allLoanPayments);
            }
        }

        if (Array.isArray(weeklyPayments)) {
            const wpToUpsert = weeklyPayments.map(p => ({
                id: p.id,
                member_id: p.memberId ?? p.member_id,
                action_alias: p.actionAlias ?? p.action_alias ?? null,
                year: p.year,
                month: p.month,
                week: p.week,
                amount: p.amount ?? 0,
                date: p.date
            }));
            await pruneMissingRows('weekly_payments', wpToUpsert.map(p => p.id));
            if (wpToUpsert.length > 0) {
                await upsertInChunks('weekly_payments', wpToUpsert);
            }
        }

        if (Array.isArray(monthlyFees)) {
            const mfToUpsert = monthlyFees.map(f => ({
                id: f.id,
                member_id: f.memberId ?? f.member_id,
                action_alias: f.actionAlias ?? f.action_alias ?? null,
                year: f.year,
                month: f.month,
                amount: f.amount ?? 0,
                date: f.date
            }));
            await pruneMissingRows('monthly_fees', mfToUpsert.map(f => f.id));
            if (mfToUpsert.length > 0) {
                await upsertInChunks('monthly_fees', mfToUpsert);
            }
        }

        if (Array.isArray(memberActivities)) {
            const maToUpsert = memberActivities.map(ma => ({
                id: ma.id,
                activity_id: ma.activityId ?? ma.activity_id,
                member_id: ma.memberId ?? ma.member_id,
                action_alias: ma.actionAlias ?? ma.action_alias ?? null,
                tickets_sold: ma.ticketsSold ?? ma.tickets_sold ?? 0,
                tickets_returned: ma.ticketsReturned ?? ma.tickets_returned ?? 0,
                amount_paid: ma.amountPaid ?? ma.amount_paid ?? 0,
                fully_paid: ma.fullyPaid ?? ma.fully_paid ?? false
            }));
            await pruneMissingRows('member_activities', maToUpsert.map(ma => ma.id));
            if (maToUpsert.length > 0) {
                await upsertInChunks('member_activities', maToUpsert);
            }
        }

        if (Array.isArray(expenses)) {
            const expensesToUpsert = expenses.map(e => ({
                id: e.id,
                description: e.description,
                category: e.category || 'General',
                amount: e.amount ?? 0,
                date: e.date,
                notes: e.notes ?? null
            }));
            await pruneMissingRows('expenses', expensesToUpsert.map(e => e.id), { ignoreMissing: expensesToUpsert.length === 0 });
            if (expensesToUpsert.length > 0) {
                try {
                    await upsertInChunks('expenses', expensesToUpsert);
                } catch (errExp) {
                    if (isMissingTableError(errExp, 'expenses')) {
                        return res.status(400).json({
                            success: false,
                            error: 'La tabla "expenses" no existe aún en Supabase; créala antes de restaurar gastos.'
                        });
                    }
                    throw errExp;
                }
            }
        }

        // 3. Prune obsolete parent rows (now that child rows were synced/cleaned)
        if (Array.isArray(loans)) {
            await pruneMissingRows('loans', loans.map(l => l.id).filter(Boolean));
        }
        if (Array.isArray(activities)) {
            await pruneMissingRows('activities', activities.map(a => a.id).filter(Boolean));
        }
        if (Array.isArray(members)) {
            // Keep any member still referenced by users or remaining loans to satisfy FK constraints
            const [existingUsers, existingLoans] = await Promise.all([
                fetchAllRows(() => supabase.from('users').select('member_id')),
                fetchAllRows(() => supabase.from('loans').select('member_id'))
            ]);
            const protectedMemberIds = new Set(
                [...existingUsers, ...existingLoans]
                    .map(row => row.member_id)
                    .filter(Boolean)
            );
            await pruneMissingRows(
                'members',
                members.map(m => m.id).filter(Boolean),
                { protectedIds: protectedMemberIds }
            );
        }

        res.json({
            success: true,
            message: 'Copia de seguridad restaurada correctamente',
            restored: {
                members: Array.isArray(members) ? members.length : 0,
                users: Array.isArray(users) ? users.length : 0,
                loans: Array.isArray(loans) ? loans.length : 0,
                weeklyPayments: Array.isArray(weeklyPayments) ? weeklyPayments.length : 0,
                monthlyFees: Array.isArray(monthlyFees) ? monthlyFees.length : 0,
                activities: Array.isArray(activities) ? activities.length : 0,
                memberActivities: Array.isArray(memberActivities) ? memberActivities.length : 0,
                expenses: Array.isArray(expenses) ? expenses.length : 0
            }
        });
    } catch (err) {
        handleError(res, err);
    }
});

// Start server only if run directly (local dev)
if (process.env.NODE_ENV !== 'production') {
    app.listen(PORT, () => {
        console.log(`🚀 Banquito API Server running on http://localhost:${PORT}`);
    });
}

// Export for Vercel
export default app;
