// Script para ver y corregir el préstamo de Yusbely Cedeño
// La foto muestra: Inicio 15/6/2026, Vence 11/9/2026
// La fecha 11/9/2026 probablemente se generó erroneamente por abonos de capital
// El vencimiento correcto debería ser 15/7/2026 (1 mes desde el inicio)

import { createClient } from '@supabase/supabase-js';

const supabase = createClient(
    'https://sltufpairovzsiiowhdl.supabase.co',
    'sb_secret_xGQro7rOZC_ViBiI6LOfxA_J1ZuhMAp'
);

async function fixYusbelyLoan() {
    console.log('=== Buscando préstamo de Yusbely Cedeño ===\n');

    // Buscar el socio Yusbely
    const { data: members, error: membErr } = await supabase
        .from('members')
        .select('*')
        .ilike('name', '%yusbely%');

    if (membErr) {
        console.error('Error buscando socio:', membErr);
        return;
    }

    console.log('Socios encontrados:', JSON.stringify(members, null, 2));

    if (!members || members.length === 0) {
        console.log('No se encontró el socio Yusbely');
        return;
    }

    // Buscar los préstamos de Yusbely
    for (const member of members) {
        console.log(`\n--- Buscando préstamos de: ${member.name} (id: ${member.id}) ---`);
        
        const { data: loans, error: loanErr } = await supabase
            .from('loans')
            .select('*')
            .eq('member_id', member.id);

        if (loanErr) {
            console.error('Error buscando préstamos:', loanErr);
            continue;
        }

        if (!loans || loans.length === 0) {
            console.log('No se encontraron préstamos para este socio');
            continue;
        }

        console.log(`\nPréstamos encontrados (${loans.length}):`);
        for (const loan of loans) {
            console.log('\nPréstamo:');
            console.log('  ID:', loan.id);
            console.log('  Alias/Acción:', loan.action_alias || loan.actionAlias || 'N/A');
            console.log('  Monto:', loan.amount);
            console.log('  Tasa de interés:', loan.interest_rate || loan.interestRate, '%');
            console.log('  Fecha inicio:', loan.start_date || loan.startDate);
            console.log('  Fecha vencimiento ACTUAL:', loan.end_date || loan.endDate);
            console.log('  Estado:', loan.status);
            
            // Mostrar los pagos
            const payments = typeof loan.payments === 'string' 
                ? JSON.parse(loan.payments) 
                : (loan.payments || []);
            
            console.log(`  Pagos registrados (${payments.length}):`);
            for (const p of payments) {
                console.log(`    - ${p.paymentType || p.payment_type}: $${p.amount} en ${p.date}`);
            }
        }
    }

    console.log('\n=== FIN DEL DIAGNÓSTICO ===');
    console.log('\nPara corregir el préstamo, ejecuta fix_yusbely_loan_update.js después de revisar los datos.');
}

fixYusbelyLoan().catch(console.error);
