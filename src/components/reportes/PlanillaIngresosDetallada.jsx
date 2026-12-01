import { useState, useMemo } from 'react';
import { Building, Calendar, FileSpreadsheet, FileText, CheckCircle2 } from 'lucide-react';
import jsPDF from 'jspdf';
import toast from 'react-hot-toast';

const MESES_NOMBRE = [
  'ENERO', 'FEBRERO', 'MARZO', 'ABRIL', 'MAYO', 'JUNIO',
  'JULIO', 'AGOSTO', 'SEPTIEMBRE', 'OCTUBRE', 'NOVIEMBRE', 'DICIEMBRE'
];

const formatFechaDMY = (fechaStr) => {
  if (!fechaStr) return '';
  const soloFecha = String(fechaStr).split('T')[0];
  const [y, m, d] = soloFecha.split('-');
  if (!y || !m || !d) return '';
  return `${d.padStart(2, '0')}/${m.padStart(2, '0')}/${y}`;
};

const parseFechaSinHora = (fechaStr) => {
  if (!fechaStr) return null;
  const soloFecha = String(fechaStr).split('T')[0];
  const [y, m, d] = soloFecha.split('-').map(Number);
  if (!y || !m || !d) return null;
  return new Date(y, m - 1, d);
};

// Clasifica cada concepto en las columnas de la planilla
const clasificarConcepto = (nombre = '') => {
  const n = nombre.toUpperCase();
  if (n.includes('ALQUILER') || n.includes('RENTA') || n.includes('CANON')) return 'alquiler';
  if (n.includes('EXPENSA')) return 'expensas';
  if (n.includes('AGUA')) return 'agua';
  if (n.includes('LUZ') || n.includes('ELECTRIC')) return 'luz';
  if (n.includes('GARAJE') || n.includes('PARQUEO')) return 'garaje';
  return 'otros';
};

export function PlanillaIngresosDetallada({
  edificios = [],
  departamentos = [],
  contratos = [],
  cobros = [],
  pagos = [],
  usuariosMap = {},
  conceptosMap = {},
}) {
  const hoy = useMemo(() => new Date(), []);
  const [idEdificioSel, setIdEdificioSel] = useState(() =>
    edificios.length > 0 ? String(edificios[0].id_edificio || edificios[0].id) : ''
  );
  const [mesSel, setMesSel] = useState(String(hoy.getMonth() + 1));
  const [anioSel, setAnioSel] = useState(String(hoy.getFullYear()));
  const [soloCobrados, setSoloCobrados] = useState(false);

  const aniosDisponibles = useMemo(() => {
    const set = new Set([hoy.getFullYear() - 1, hoy.getFullYear(), hoy.getFullYear() + 1]);
    cobros.forEach((c) => c.periodo_anio && set.add(Number(c.periodo_anio)));
    return Array.from(set).sort((a, b) => b - a);
  }, [cobros, hoy]);

  const edificioActual = useMemo(() => {
    if (!idEdificioSel && edificios.length > 0) return edificios[0];
    return edificios.find((e) => String(e.id_edificio || e.id) === String(idEdificioSel)) || null;
  }, [edificios, idEdificioSel]);

  const nombreEdificioTitulo = (edificioActual?.nombre || 'GENERAL').toUpperCase();
  const nombreMesTitulo = MESES_NOMBRE[Number(mesSel) - 1] || '';
  const tituloPlanilla = `PLANILLA DE INGRESOS ${nombreEdificioTitulo} (${nombreMesTitulo} ${anioSel})`;

  const pagosPorCobro = useMemo(() => {
    const map = new Map();
    pagos.forEach((p) => {
      if ((p.estado || 'ACTIVO').toUpperCase() === 'ANULADO') return;
      const k = Number(p.id_cobro);
      if (!map.has(k)) map.set(k, []);
      map.get(k).push(p);
    });
    return map;
  }, [pagos]);

  const { filas, totales } = useMemo(() => {
    const idEdTarget = edificioActual ? Number(edificioActual.id_edificio || edificioActual.id) : null;
    const mesNum = Number(mesSel);
    const anioNum = Number(anioSel);
    const inicioMes = new Date(anioNum, mesNum - 1, 1);
    const finMes = new Date(anioNum, mesNum, 0);

    const deptosEdificio = departamentos
      .filter((d) => !idEdTarget || Number(d.id_edificio) === idEdTarget)
      .sort((a, b) => {
        const cmpPiso = String(a.piso ?? '').localeCompare(String(b.piso ?? ''), undefined, {
          numeric: true,
          sensitivity: 'base',
        });
        if (cmpPiso !== 0) return cmpPiso;
        return String(a.numero_departamento || a.numero || '').localeCompare(
          String(b.numero_departamento || b.numero || ''),
          undefined,
          { numeric: true }
        );
      });

    const rows = deptosEdificio.map((depto) => {
      const idDep = Number(depto.id_departamento || depto.id);
      const piso = depto.piso ?? '-';
      const num = depto.numero_departamento || depto.numero || 'S/N';
      const pisoDeptoLabel = `P${piso} - ${num}`;

      const contratoVigente = contratos.find((c) => {
        if (Number(c.id_departamento) !== idDep) return false;
        const est = (c.estado || 'ACTIVO').toUpperCase();
        if (est === 'CANCELADO') return false;
        const fIni = parseFechaSinHora(c.fecha_inicio);
        const fFin = parseFechaSinHora(c.fecha_fin);
        if (fIni && fIni > finMes) return false;
        if (fFin && fFin < inicioMes) return false;
        return true;
      });

      if (!contratoVigente) {
        return {
          idDep,
          pisoDepto: pisoDeptoLabel,
          numInquilinos: '',
          fechaPago: '',
          inquilino: 'DISPONIBLE',
          garantia: 0,
          alquiler: 0,
          expensas: 0,
          agua: 0,
          luz: 0,
          garaje: 0,
          totalBs: 0,
          totalSus: 0,
          moneda: 'BOB',
          ocupado: false,
        };
      }

      const idContrato = Number(contratoVigente.id_contrato || contratoVigente.id);
      const usr = usuariosMap[contratoVigente.id_usuario];
      const moneda = (contratoVigente.moneda || 'BOB').toUpperCase();
      const numInquilinos = Array.isArray(contratoVigente.habitantes)
        ? contratoVigente.habitantes.length
        : 1;

      const cobrosMes = cobros.filter(
        (c) =>
          Number(c.id_contrato) === idContrato &&
          Number(c.periodo_mes) === mesNum &&
          Number(c.periodo_anio) === anioNum
      );

      let alquiler = 0;
      let expensas = 0;
      let agua = 0;
      let luz = 0;
      let garaje = 0;
      let fechaPagoDetectada = '';

      cobrosMes.forEach((c) => {
        const est = (c.estado || 'PENDIENTE').toUpperCase();
        const esPagado = est === 'PAGADO' || est === 'RECIBO_ENVIADO';
        if (soloCobrados && !esPagado) return;

        const idCobro = Number(c.id_cobro || c.id);
        const listaPagos = pagosPorCobro.get(idCobro) || [];
        const ultimoPago = listaPagos[listaPagos.length - 1];

        if (ultimoPago?.fecha_pago && !fechaPagoDetectada) {
          fechaPagoDetectada = formatFechaDMY(ultimoPago.fecha_pago);
        } else if (esPagado && c.updated_date && !fechaPagoDetectada) {
          fechaPagoDetectada = formatFechaDMY(c.updated_date);
        }

        const monto =
          soloCobrados && listaPagos.length > 0
            ? listaPagos.reduce((s, p) => s + Number(p.monto_pagado || 0), 0)
            : Number(c.monto || 0);

        const nombreConc = conceptosMap[c.id_concepto] || c.descripcion || '';
        const cat = clasificarConcepto(nombreConc);

        if (cat === 'alquiler') alquiler += monto;
        else if (cat === 'expensas') expensas += monto;
        else if (cat === 'agua') agua += monto;
        else if (cat === 'luz') luz += monto;
        else if (cat === 'garaje') garaje += monto;
        else expensas += monto;
      });

      const fIniContrato = parseFechaSinHora(contratoVigente.fecha_inicio);
      const esMesInicio =
        fIniContrato &&
        fIniContrato.getMonth() + 1 === mesNum &&
        fIniContrato.getFullYear() === anioNum;
      const garantia = esMesInicio ? Number(contratoVigente.garantia || 0) : 0;

      const sumaMes = alquiler + expensas + agua + luz + garaje;
      const esDolares = moneda === 'USD' || moneda === '$US';

      return {
        idDep,
        pisoDepto: pisoDeptoLabel,
        numInquilinos,
        fechaPago: fechaPagoDetectada || '-',
        inquilino: usr?.nombreCompleto || `Inquilino #${contratoVigente.id_usuario}`,
        garantia,
        alquiler,
        expensas,
        agua,
        luz,
        garaje,
        totalBs: esDolares ? 0 : sumaMes,
        totalSus: esDolares ? sumaMes : 0,
        moneda,
        ocupado: true,
      };
    });

    const sums = rows.reduce(
      (acc, r) => ({
        inquilinos: acc.inquilinos + (Number(r.numInquilinos) || 0),
        garantia: acc.garantia + r.garantia,
        alquiler: acc.alquiler + r.alquiler,
        expensas: acc.expensas + r.expensas,
        agua: acc.agua + r.agua,
        luz: acc.luz + r.luz,
        garaje: acc.garaje + r.garaje,
        totalBs: acc.totalBs + r.totalBs,
        totalSus: acc.totalSus + r.totalSus,
      }),
      { inquilinos: 0, garantia: 0, alquiler: 0, expensas: 0, agua: 0, luz: 0, garaje: 0, totalBs: 0, totalSus: 0 }
    );

    return { filas: rows, totales: sums };
  }, [edificioActual, departamentos, contratos, cobros, pagosPorCobro, usuariosMap, conceptosMap, mesSel, anioSel, soloCobrados]);

  const fmtNum = (n) => (n && n > 0 ? Number(n).toFixed(2) : '-');

  const exportarExcelPlanilla = () => {
    const filaTitulo = [tituloPlanilla];
    const filaGrupo = ['', '', '', '', '', '', 'SERVICIOS PUBLICOS Y OTROS', '', '', '', '', ''];
    const filaHeaders = [
      'PISO DPTO.',
      'N° DE INQUILINOS',
      'FECHA DE PAGO',
      'NOMBRE DE INQUILINO CONTRATANTE',
      'GARANTIA',
      'ALQUILER',
      'EXPENSAS',
      'AGUA',
      'LUZ',
      'GARAJE',
      'TOTAL BS.',
      'TOTAL $US.',
    ];

    const bodyRows = filas.map((r) => [
      r.pisoDepto,
      r.numInquilinos,
      r.fechaPago,
      r.inquilino,
      r.garantia ? r.garantia.toFixed(2) : '',
      r.alquiler ? r.alquiler.toFixed(2) : '',
      r.expensas ? r.expensas.toFixed(2) : '',
      r.agua ? r.agua.toFixed(2) : '',
      r.luz ? r.luz.toFixed(2) : '',
      r.garaje ? r.garaje.toFixed(2) : '',
      r.totalBs ? r.totalBs.toFixed(2) : '',
      r.totalSus ? r.totalSus.toFixed(2) : '',
    ]);

    const filaTotales = [
      'TOTALES',
      totales.inquilinos,
      '',
      '',
      totales.garantia.toFixed(2),
      totales.alquiler.toFixed(2),
      totales.expensas.toFixed(2),
      totales.agua.toFixed(2),
      totales.luz.toFixed(2),
      totales.garaje.toFixed(2),
      totales.totalBs.toFixed(2),
      totales.totalSus.toFixed(2),
    ];

    const csv =
      '\uFEFF' +
      [filaTitulo, filaGrupo, filaHeaders, ...bodyRows, filaTotales]
        .map((row) => row.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(';'))
        .join('\n');

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Planilla_Ingresos_${nombreEdificioTitulo}_${nombreMesTitulo}_${anioSel}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    toast.success('Planilla descargada para Excel');
  };

  // Exportación PDF nativa con jsPDF (doble cabecera agrupada)
  const exportarPDFPlanilla = () => {
    const doc = new jsPDF('landscape');
    doc.setFontSize(13);
    doc.setFont('helvetica', 'bold');
    doc.text(tituloPlanilla, 148.5, 13, { align: 'center' });

    const cols = [
      { label: 'PISO DPTO.', w: 20, align: 'center' },
      { label: 'N° INQ.', w: 14, align: 'center' },
      { label: 'FECHA PAGO', w: 22, align: 'center' },
      { label: 'INQUILINO CONTRATANTE', w: 56, align: 'left' },
      { label: 'GARANTIA', w: 21, align: 'right' },
      { label: 'ALQUILER', w: 22, align: 'right' },
      { label: 'EXPENSAS', w: 21, align: 'right' },
      { label: 'AGUA', w: 18, align: 'right' },
      { label: 'LUZ', w: 18, align: 'right' },
      { label: 'GARAJE', w: 18, align: 'right' },
      { label: 'TOTAL BS.', w: 23, align: 'right' },
      { label: 'TOTAL $US.', w: 22, align: 'right' },
    ];

    const startX = 11;
    let y = 19;

    const dibujarCabecera = () => {
      // Fila 1 de cabecera agrupada
      doc.setFillColor(15, 23, 42);
      doc.rect(startX, y, 275, 6, 'F');
      doc.setTextColor(255, 255, 255);
      doc.setFontSize(7);
      doc.setFont('helvetica', 'bold');
      // Bloque Servicios Públicos empieza en col 6 (x = 11 + 20+14+22+56+21+22 = 166), ancho = 21+18+18+18 = 75
      doc.text('SERVICIOS PUBLICOS Y OTROS', 166 + 37.5, y + 4.2, { align: 'center' });
      y += 6;

      // Fila 2 de cabecera
      doc.setFillColor(30, 41, 59);
      doc.rect(startX, y, 275, 6.5, 'F');
      let x = startX;
      cols.forEach((c) => {
        const tx = c.align === 'right' ? x + c.w - 1.5 : c.align === 'center' ? x + c.w / 2 : x + 1.5;
        doc.text(c.label, tx, y + 4.5, { align: c.align });
        x += c.w;
      });
      y += 6.5;
    };

    dibujarCabecera();

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);

    filas.forEach((r, idx) => {
      if (y > 188) {
        doc.addPage();
        y = 14;
        dibujarCabecera();
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.2);
      }

      if (idx % 2 === 1) {
        doc.setFillColor(248, 250, 252);
        doc.rect(startX, y, 275, 6, 'F');
      }
      doc.setDrawColor(203, 213, 225);
      doc.rect(startX, y, 275, 6, 'S');
      doc.setTextColor(r.ocupado ? 15 : 148, r.ocupado ? 23 : 163, r.ocupado ? 42 : 184);

      const valores = [
        r.pisoDepto,
        r.numInquilinos || '-',
        r.fechaPago || '-',
        String(r.inquilino || '').slice(0, 32),
        fmtNum(r.garantia),
        fmtNum(r.alquiler),
        fmtNum(r.expensas),
        fmtNum(r.agua),
        fmtNum(r.luz),
        fmtNum(r.garaje),
        fmtNum(r.totalBs),
        fmtNum(r.totalSus),
      ];

      let x = startX;
      valores.forEach((val, i) => {
        const c = cols[i];
        const tx = c.align === 'right' ? x + c.w - 1.5 : c.align === 'center' ? x + c.w / 2 : x + 1.5;
        doc.text(String(val), tx, y + 4.2, { align: c.align });
        x += c.w;
      });
      y += 6;
    });

    // Fila Totales
    doc.setFillColor(226, 232, 240);
    doc.rect(startX, y, 275, 7, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 23, 42);
    const valsTot = [
      'TOTALES',
      String(totales.inquilinos),
      '',
      '',
      totales.garantia.toFixed(2),
      totales.alquiler.toFixed(2),
      totales.expensas.toFixed(2),
      totales.agua.toFixed(2),
      totales.luz.toFixed(2),
      totales.garaje.toFixed(2),
      totales.totalBs.toFixed(2),
      totales.totalSus.toFixed(2),
    ];
    let x = startX;
    valsTot.forEach((val, i) => {
      const c = cols[i];
      const tx = c.align === 'right' ? x + c.w - 1.5 : c.align === 'center' ? x + c.w / 2 : x + 1.5;
      doc.text(String(val), tx, y + 4.8, { align: c.align });
      x += c.w;
    });

    doc.save(`Planilla_${nombreEdificioTitulo}_${nombreMesTitulo}_${anioSel}.pdf`);
    toast.success('Planilla PDF descargada');
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-slate-100">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative flex items-center">
            <Building size={15} className="absolute left-3 text-slate-400 pointer-events-none" />
            <select
              value={idEdificioSel}
              onChange={(e) => setIdEdificioSel(e.target.value)}
              className="py-2 pl-8 pr-6 bg-slate-50 border border-slate-200 rounded-xl text-xs font-extrabold text-slate-800 outline-none focus:border-indigo-600 cursor-pointer"
            >
              {edificios.map((ed) => (
                <option key={ed.id_edificio || ed.id} value={ed.id_edificio || ed.id}>
                  {ed.nombre}
                </option>
              ))}
            </select>
          </div>

          <div className="relative flex items-center">
            <Calendar size={15} className="absolute left-3 text-slate-400 pointer-events-none" />
            <select
              value={mesSel}
              onChange={(e) => setMesSel(e.target.value)}
              className="py-2 pl-8 pr-6 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-700 outline-none focus:border-indigo-600 cursor-pointer"
            >
              {MESES_NOMBRE.map((m, idx) => (
                <option key={m} value={String(idx + 1)}>
                  {m}
                </option>
              ))}
            </select>
          </div>

          <select
            value={anioSel}
            onChange={(e) => setAnioSel(e.target.value)}
            className="py-2 px-3 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-700 outline-none focus:border-indigo-600 cursor-pointer"
          >
            {aniosDisponibles.map((a) => (
              <option key={a} value={String(a)}>
                {a}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => setSoloCobrados((prev) => !prev)}
            className={`px-3 py-2 rounded-xl text-xs font-bold border flex items-center gap-1.5 transition-colors cursor-pointer ${
              soloCobrados
                ? 'bg-emerald-50 text-emerald-700 border-emerald-300'
                : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
            }`}
          >
            <CheckCircle2 size={14} />
            {soloCobrados ? 'Mostrando Solo Pagados' : 'Incluir Pendientes y Pagados'}
          </button>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={exportarExcelPlanilla}
            className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-extrabold flex items-center gap-1.5 shadow-sm cursor-pointer"
          >
            <FileSpreadsheet size={15} /> Excel
          </button>
          <button
            type="button"
            onClick={exportarPDFPlanilla}
            className="px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-extrabold flex items-center gap-1.5 shadow-sm cursor-pointer"
          >
            <FileText size={15} /> Imprimir / PDF
          </button>
        </div>
      </div>

      {/* Título Centrado estilo Planilla */}
      <div className="text-center py-2">
        <h3 className="text-base md:text-lg font-black tracking-wide text-slate-900 uppercase">
          {tituloPlanilla}
        </h3>
      </div>

      {/* Tabla con Cabecera Agrupada (sin Amoblado) */}
      <div className="overflow-x-auto border-2 border-slate-800 rounded-lg">
        <table className="w-full border-collapse min-w-[980px] text-xs">
          <thead>
            <tr className="bg-slate-900 text-white font-extrabold uppercase text-[11px] tracking-wider">
              <th rowSpan={2} className="border border-slate-700 px-3 py-2.5 text-center">
                PISO<br />DPTO.
              </th>
              <th rowSpan={2} className="border border-slate-700 px-3 py-2.5 text-center">
                N° DE<br />INQUILINOS
              </th>
              <th rowSpan={2} className="border border-slate-700 px-3 py-2.5 text-center">
                FECHA DE PAGO
              </th>
              <th rowSpan={2} className="border border-slate-700 px-4 py-2.5 text-center min-w-[220px]">
                NOMBRE DE INQUILINO CONTRATANTE
              </th>
              <th rowSpan={2} className="border border-slate-700 px-3 py-2.5 text-center">
                GARANTÍA
              </th>
              <th rowSpan={2} className="border border-slate-700 px-3 py-2.5 text-center">
                ALQUILER
              </th>
              <th colSpan={4} className="border border-slate-700 px-3 py-2 text-center bg-slate-800">
                SERVICIOS PÚBLICOS Y OTROS
              </th>
              <th rowSpan={2} className="border border-slate-700 px-3 py-2.5 text-center bg-blue-950">
                TOTAL BS.
              </th>
              <th rowSpan={2} className="border border-slate-700 px-3 py-2.5 text-center bg-emerald-950">
                TOTAL<br />$US.
              </th>
            </tr>
            <tr className="bg-slate-800 text-slate-200 font-bold uppercase text-[10px]">
              <th className="border border-slate-700 px-2.5 py-2 text-center">EXPENSAS</th>
              <th className="border border-slate-700 px-2.5 py-2 text-center">AGUA</th>
              <th className="border border-slate-700 px-2.5 py-2 text-center">LUZ</th>
              <th className="border border-slate-700 px-2.5 py-2 text-center">GARAJE</th>
            </tr>
          </thead>

          <tbody className="divide-y divide-slate-300">
            {filas.length > 0 ? (
              filas.map((r) => (
                <tr
                  key={r.idDep}
                  className={r.ocupado ? 'bg-white hover:bg-slate-50' : 'bg-slate-50/70 text-slate-400'}
                >
                  <td className="border border-slate-300 px-3 py-2.5 text-center font-mono font-extrabold text-slate-900">
                    {r.pisoDepto}
                  </td>
                  <td className="border border-slate-300 px-3 py-2.5 text-center font-bold">
                    {r.numInquilinos || '-'}
                  </td>
                  <td className="border border-slate-300 px-3 py-2.5 text-center font-medium">
                    {r.fechaPago || '-'}
                  </td>
                  <td className={`border border-slate-300 px-4 py-2.5 font-bold ${r.ocupado ? 'text-slate-900' : 'italic text-slate-400'}`}>
                    {r.inquilino}
                  </td>
                  <td className="border border-slate-300 px-3 py-2.5 text-right font-semibold">
                    {fmtNum(r.garantia)}
                  </td>
                  <td className="border border-slate-300 px-3 py-2.5 text-right font-bold text-slate-800">
                    {fmtNum(r.alquiler)}
                  </td>
                  <td className="border border-slate-300 px-2.5 py-2.5 text-right">
                    {fmtNum(r.expensas)}
                  </td>
                  <td className="border border-slate-300 px-2.5 py-2.5 text-right">
                    {fmtNum(r.agua)}
                  </td>
                  <td className="border border-slate-300 px-2.5 py-2.5 text-right">
                    {fmtNum(r.luz)}
                  </td>
                  <td className="border border-slate-300 px-2.5 py-2.5 text-right">
                    {fmtNum(r.garaje)}
                  </td>
                  <td className="border border-slate-300 px-3 py-2.5 text-right font-black text-blue-900 bg-blue-50/40">
                    {fmtNum(r.totalBs)}
                  </td>
                  <td className="border border-slate-300 px-3 py-2.5 text-right font-black text-emerald-900 bg-emerald-50/40">
                    {fmtNum(r.totalSus)}
                  </td>
                </tr>
              ))
            ) : (
              <tr>
                <td colSpan="12" className="py-10 text-center text-slate-400">
                  No hay unidades registradas en este edificio.
                </td>
              </tr>
            )}
          </tbody>

          <tfoot>
            <tr className="bg-slate-100 font-black text-slate-900 border-t-2 border-slate-800">
              <td className="border border-slate-300 px-3 py-3 text-center uppercase">TOTALES</td>
              <td className="border border-slate-300 px-3 py-3 text-center">{totales.inquilinos}</td>
              <td className="border border-slate-300 px-3 py-3"></td>
              <td className="border border-slate-300 px-4 py-3 text-right text-slate-500 text-[11px] uppercase">
                Resumen Consolidado:
              </td>
              <td className="border border-slate-300 px-3 py-3 text-right">{totales.garantia.toFixed(2)}</td>
              <td className="border border-slate-300 px-3 py-3 text-right">{totales.alquiler.toFixed(2)}</td>
              <td className="border border-slate-300 px-2.5 py-3 text-right">{totales.expensas.toFixed(2)}</td>
              <td className="border border-slate-300 px-2.5 py-3 text-right">{totales.agua.toFixed(2)}</td>
              <td className="border border-slate-300 px-2.5 py-3 text-right">{totales.luz.toFixed(2)}</td>
              <td className="border border-slate-300 px-2.5 py-3 text-right">{totales.garaje.toFixed(2)}</td>
              <td className="border border-slate-300 px-3 py-3 text-right text-blue-800 bg-blue-100/70 text-sm">
                {totales.totalBs.toFixed(2)}
              </td>
              <td className="border border-slate-300 px-3 py-3 text-right text-emerald-800 bg-emerald-100/70 text-sm">
                {totales.totalSus.toFixed(2)}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}