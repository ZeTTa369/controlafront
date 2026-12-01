import { useState, useEffect, useMemo } from 'react';
import {
  Building,
  Calendar,
  FileSpreadsheet,
  FileText,
  Loader2,
  Scale,
  Phone,
  Search,
  Wrench
} from 'lucide-react';
import jsPDF from 'jspdf';
import toast from 'react-hot-toast';
import { BASE_URL, getAuthHeaders, handleResponse } from '../../api/config';
import { listarContratos } from '../../services/contratoService';
import { listarUsuarios } from '../../services/usuarioService';
import { listarCobros } from '../../services/cobroPagoService';
import { listarRefacciones } from '../../services/refaccionService';
import { generarCodigoDepartamento } from '../utils/codigoDepartamento';
import { PlanillaIngresosDetallada } from './PlanillaIngresosDetallada';

const MESES_NOMBRE = [
  'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
  'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'
];

const formatFechaDMY = (fechaStr) => {
  if (!fechaStr) return 'N/A';
  const soloFecha = String(fechaStr).split('T')[0];
  const [y, m, d] = soloFecha.split('-');
  if (!y || !m || !d) return fechaStr;
  return `${d.padStart(2, '0')}/${m.padStart(2, '0')}/${y}`;
};

const parseFechaSinHora = (fechaStr) => {
  if (!fechaStr) return null;
  const soloFecha = String(fechaStr).split('T')[0];
  const [y, m, d] = soloFecha.split('-').map(Number);
  if (!y || !m || !d) return null;
  return new Date(y, m - 1, d);
};

export function ModuloReportesPropietario({ tipoReporte = 'INGRESOS', onIrACobros }) {
  const hoy = useMemo(() => new Date(), []);
  const [loading, setLoading] = useState(true);

  const [edificios, setEdificios] = useState([]);
  const [departamentos, setDepartamentos] = useState([]);
  const [contratos, setContratos] = useState([]);
  const [cobros, setCobros] = useState([]);
  const [pagos, setPagos] = useState([]);
  const [refacciones, setRefacciones] = useState([]);
  const [usuariosMap, setUsuariosMap] = useState({});
  const [conceptosMap, setConceptosMap] = useState({});

  const [filtroEdificio, setFiltroEdificio] = useState('');
  const [filtroMes, setFiltroMes] = useState(String(hoy.getMonth() + 1));
  const [filtroAnio, setFiltroAnio] = useState(String(hoy.getFullYear()));
  const [filtroSubEstado, setFiltroSubEstado] = useState('TODOS');
  const [busqueda, setBusqueda] = useState('');

  useEffect(() => {
    setFiltroSubEstado('TODOS');
    setBusqueda('');
  }, [tipoReporte]);

  useEffect(() => {
    cargarDatosReportes();
  }, []);

  const cargarDatosReportes = async () => {
    setLoading(true);
    try {
      const [
        resEdificios,
        resDeptos,
        dataContratos,
        dataCobros,
        resPagos,
        dataRefacciones,
        dataUsers,
        resConceptos,
      ] = await Promise.all([
        fetch(`${BASE_URL}/edificios`, { headers: getAuthHeaders() }).then(handleResponse).catch(() => []),
        fetch(`${BASE_URL}/departamentos`, { headers: getAuthHeaders() }).then(handleResponse).catch(() => []),
        listarContratos().catch(() => []),
        listarCobros().catch(() => []),
        fetch(`${BASE_URL}/pagos`, { headers: getAuthHeaders() }).then(handleResponse).catch(() => []),
        listarRefacciones().catch(() => []),
        listarUsuarios().catch(() => []),
        fetch(`${BASE_URL}/conceptos`, { headers: getAuthHeaders() }).then(handleResponse).catch(() => []),
      ]);

      setEdificios(Array.isArray(resEdificios) ? resEdificios : []);
      setDepartamentos(Array.isArray(resDeptos) ? resDeptos : []);
      setContratos(Array.isArray(dataContratos) ? dataContratos : []);
      setCobros(Array.isArray(dataCobros) ? dataCobros : []);
      setPagos(Array.isArray(resPagos) ? resPagos : []);
      setRefacciones(Array.isArray(dataRefacciones) ? dataRefacciones : []);

      const mapUsr = {};
      if (Array.isArray(dataUsers)) {
        dataUsers.forEach((u) => {
          const id = u.id_usuario || u.id;
          mapUsr[id] = {
            ...u,
            nombreCompleto: `${u.nombre || ''} ${u.primer_apellido || ''} ${u.segundo_apellido || ''}`.trim() || `Inquilino #${id}`,
          };
        });
      }
      setUsuariosMap(mapUsr);

      const mapConc = {};
      if (Array.isArray(resConceptos)) {
        resConceptos.forEach((c) => {
          mapConc[c.id_concepto || c.id] = c.nombre;
        });
      }
      setConceptosMap(mapConc);
    } catch (error) {
      console.error('Error cargando reportes:', error);
      toast.error('No se pudieron cargar los datos de reportes');
    } finally {
      setLoading(false);
    }
  };

  const edificiosMap = useMemo(() => {
    const m = {};
    edificios.forEach((e) => {
      m[e.id_edificio || e.id] = e;
    });
    return m;
  }, [edificios]);

  const deptosMap = useMemo(() => {
    const m = {};
    departamentos.forEach((d) => {
      const id = d.id_departamento || d.id;
      const ed = edificiosMap[d.id_edificio];
      const edNombre = ed?.nombre || 'Edificio';
      const num = d.numero_departamento || d.numero || 'S/N';
      const piso = d.piso || 1;
      const codigo = generarCodigoDepartamento({
        nombreEdificio: edNombre,
        piso,
        numeroDepartamento: num,
        bloque: d.bloque,
      });
      m[id] = {
        ...d,
        edNombre,
        codigo,
        etiqueta: `${edNombre} - Piso ${piso} Depto ${num}`,
      };
    });
    return m;
  }, [departamentos, edificiosMap]);

  const contratosMap = useMemo(() => {
    const m = {};
    contratos.forEach((c) => {
      m[c.id_contrato || c.id] = c;
    });
    return m;
  }, [contratos]);

  const aniosDisponibles = useMemo(() => {
    const setAnios = new Set([hoy.getFullYear() - 1, hoy.getFullYear(), hoy.getFullYear() + 1]);
    cobros.forEach((c) => c.periodo_anio && setAnios.add(Number(c.periodo_anio)));
    return Array.from(setAnios).sort((a, b) => b - a);
  }, [cobros, hoy]);

  // 1. INGRESOS Y RECAUDACIÓN
  const datosIngresos = useMemo(() => {
    const cobrosFiltrados = cobros.filter((c) => {
      const contrato = contratosMap[c.id_contrato];
      const depto = contrato ? deptosMap[contrato.id_departamento] : null;

      if (filtroEdificio && String(depto?.id_edificio) !== String(filtroEdificio)) return false;
      if (filtroAnio !== 'TODOS' && Number(c.periodo_anio) !== Number(filtroAnio)) return false;
      if (filtroMes !== 'TODOS' && Number(c.periodo_mes) !== Number(filtroMes)) return false;

      const est = (c.estado || 'PENDIENTE').toUpperCase();
      const esPagado = est === 'PAGADO' || est === 'RECIBO_ENVIADO';
      if (filtroSubEstado === 'COBRADOS' && !esPagado) return false;
      if (filtroSubEstado === 'PENDIENTES' && esPagado) return false;

      if (busqueda.trim()) {
        const term = busqueda.toLowerCase();
        const usr = contrato ? usuariosMap[contrato.id_usuario] : null;
        const conc = conceptosMap[c.id_concepto] || c.descripcion || '';
        const match =
          (depto?.codigo || '').toLowerCase().includes(term) ||
          (usr?.nombreCompleto || '').toLowerCase().includes(term) ||
          conc.toLowerCase().includes(term);
        if (!match) return false;
      }
      return true;
    });

    const pagosPorCobro = new Map();
    pagos.forEach((p) => {
      if ((p.estado || 'ACTIVO').toUpperCase() === 'ANULADO') return;
      const key = Number(p.id_cobro);
      if (!pagosPorCobro.has(key)) pagosPorCobro.set(key, []);
      pagosPorCobro.get(key).push(p);
    });

    let totalFacturado = 0;
    let totalCobrado = 0;
    let totalPendiente = 0;
    const resumenConceptos = {};

    const filas = cobrosFiltrados.map((c) => {
      const idCobro = Number(c.id_cobro || c.id);
      const contrato = contratosMap[c.id_contrato];
      const depto = contrato ? deptosMap[contrato.id_departamento] : null;
      const usr = contrato ? usuariosMap[contrato.id_usuario] : null;
      const conceptoNombre = conceptosMap[c.id_concepto] || c.descripcion || 'Concepto';

      const monto = Number(c.monto || 0);
      const est = (c.estado || 'PENDIENTE').toUpperCase();
      const esPagado = est === 'PAGADO' || est === 'RECIBO_ENVIADO';

      const listaPagos = pagosPorCobro.get(idCobro) || [];
      const montoPagadoReal =
        listaPagos.length > 0
          ? listaPagos.reduce((s, p) => s + Number(p.monto_pagado || 0), 0)
          : esPagado
          ? monto
          : 0;

      const ultimoPago = listaPagos[listaPagos.length - 1];

      totalFacturado += monto;
      totalCobrado += montoPagadoReal;
      if (!esPagado) totalPendiente += Math.max(0, monto - montoPagadoReal);

      if (!resumenConceptos[conceptoNombre]) {
        resumenConceptos[conceptoNombre] = { facturado: 0, cobrado: 0 };
      }
      resumenConceptos[conceptoNombre].facturado += monto;
      resumenConceptos[conceptoNombre].cobrado += montoPagadoReal;

      return {
        idCobro,
        periodo: `${String(c.periodo_mes).padStart(2, '0')}/${c.periodo_anio}`,
        unidad: depto?.codigo || 'N/A',
        edificio: depto?.edNombre || 'Edificio',
        inquilino: usr?.nombreCompleto || 'N/A',
        concepto: conceptoNombre,
        monto,
        montoPagado: montoPagadoReal,
        metodoPago: ultimoPago?.metodo_pago || (esPagado ? 'Registrado' : '-'),
        numTransaccion: ultimoPago?.num_transaccion || '-',
        fechaPago: ultimoPago?.fecha_pago ? formatFechaDMY(ultimoPago.fecha_pago) : '-',
        estado: est === 'RECIBO_ENVIADO' ? 'Recibo Enviado' : esPagado ? 'Pago Confirmado' : est === 'VENCIDO' ? 'En Mora' : 'X Cobrar',
        esPagado,
      };
    });

    const tasaCobranza = totalFacturado > 0 ? (totalCobrado / totalFacturado) * 100 : 0;

    return {
      filas,
      totalFacturado,
      totalCobrado,
      totalPendiente,
      tasaCobranza,
      resumenConceptos: Object.entries(resumenConceptos),
    };
  }, [cobros, pagos, contratosMap, deptosMap, usuariosMap, conceptosMap, filtroEdificio, filtroAnio, filtroMes, filtroSubEstado, busqueda]);

  // 2. BALANCE (INGRESOS VS REFACCIONES)
  const datosBalance = useMemo(() => {
    const porEdificio = {};

    const ensureEd = (idEd) => {
      const key = String(idEd || 'SIN_ED');
      if (!porEdificio[key]) {
        const ed = edificiosMap[idEd];
        porEdificio[key] = {
          idEdificio: idEd,
          nombreEdificio: ed?.nombre || 'Sin Edificio Asignado',
          ingresosCobrados: 0,
          ingresosPendientes: 0,
          gastoManoObra: 0,
          gastoMaterial: 0,
          gastoRefaccionesTotal: 0,
          cantidadRefacciones: 0,
        };
      }
      return porEdificio[key];
    };

    edificios.forEach((e) => {
      const id = e.id_edificio || e.id;
      if (!filtroEdificio || String(id) === String(filtroEdificio)) {
        ensureEd(id);
      }
    });

    cobros.forEach((c) => {
      if (filtroAnio !== 'TODOS' && Number(c.periodo_anio) !== Number(filtroAnio)) return;
      if (filtroMes !== 'TODOS' && Number(c.periodo_mes) !== Number(filtroMes)) return;

      const contrato = contratosMap[c.id_contrato];
      const depto = contrato ? deptosMap[contrato.id_departamento] : null;
      const idEd = depto?.id_edificio;
      if (filtroEdificio && String(idEd) !== String(filtroEdificio)) return;

      const bucket = ensureEd(idEd);
      const monto = Number(c.monto || 0);
      const est = (c.estado || '').toUpperCase();
      if (est === 'PAGADO' || est === 'RECIBO_ENVIADO') {
        bucket.ingresosCobrados += monto;
      } else {
        bucket.ingresosPendientes += monto;
      }
    });

    const refaccionesDetalle = [];
    refacciones.forEach((r) => {
      const estRef = (r.estado || 'PENDIENTE').toUpperCase();
      if (estRef === 'CANCELADO' || estRef === 'ANULADO') return;
      if (filtroSubEstado === 'FINALIZADAS' && estRef !== 'FINALIZADO' && estRef !== 'COMPLETADO') return;

      const depto = r.id_departamento ? deptosMap[r.id_departamento] : null;
      const idEd = r.id_edificio || depto?.id_edificio;
      if (filtroEdificio && String(idEd) !== String(filtroEdificio)) return;

      const fechaRef = parseFechaSinHora(r.fecha_fin || r.fecha_inicio || r.fecha_solicitud || r.created_date);
      if (fechaRef) {
        if (filtroAnio !== 'TODOS' && fechaRef.getFullYear() !== Number(filtroAnio)) return;
        if (filtroMes !== 'TODOS' && fechaRef.getMonth() + 1 !== Number(filtroMes)) return;
      }

      const manoObra = Number(r.costo_mano_obra || 0);
      const material = Number(r.costo_material || 0);
      const total = Number(r.costo_total || manoObra + material);

      const bucket = ensureEd(idEd);
      bucket.gastoManoObra += manoObra;
      bucket.gastoMaterial += material;
      bucket.gastoRefaccionesTotal += total;
      bucket.cantidadRefacciones += 1;

      refaccionesDetalle.push({
        id: r.id_refaccion || r.id,
        fecha: formatFechaDMY(r.fecha_fin || r.fecha_solicitud || r.created_date),
        edificio: edificiosMap[idEd]?.nombre || 'General',
        unidad: depto?.codigo || 'Áreas Comunes',
        titulo: r.titulo || 'Refacción',
        tipo: r.tipo || 'Mantenimiento',
        proveedor: r.proveedor || 'Interno',
        manoObra,
        material,
        total,
        estado: estRef,
      });
    });

    const filasEdificios = Object.values(porEdificio).map((item) => ({
      ...item,
      utilidadNeta: item.ingresosCobrados - item.gastoRefaccionesTotal,
    }));

    const totalIngresos = filasEdificios.reduce((s, x) => s + x.ingresosCobrados, 0);
    const totalEgresos = filasEdificios.reduce((s, x) => s + x.gastoRefaccionesTotal, 0);
    const utilidadNetaGlobal = totalIngresos - totalEgresos;
    const margenNeto = totalIngresos > 0 ? (utilidadNetaGlobal / totalIngresos) * 100 : 0;

    return {
      filasEdificios,
      refaccionesDetalle,
      totalIngresos,
      totalEgresos,
      utilidadNetaGlobal,
      margenNeto,
    };
  }, [edificios, cobros, refacciones, contratosMap, deptosMap, edificiosMap, filtroEdificio, filtroAnio, filtroMes, filtroSubEstado]);

  // 3. CARTERA EN MORA
  const datosMora = useMemo(() => {
    const hoySinHora = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate());
    const agrupadoContrato = {};

    cobros.forEach((c) => {
      const est = (c.estado || 'PENDIENTE').toUpperCase();
      if (est === 'PAGADO' || est === 'RECIBO_ENVIADO') return;

      const fVenc = parseFechaSinHora(c.fecha_vencimiento);
      const estaEnMora = est === 'VENCIDO' || (fVenc && fVenc < hoySinHora);
      if (!estaEnMora) return;

      const contrato = contratosMap[c.id_contrato];
      if (!contrato) return;
      const depto = deptosMap[contrato.id_departamento];
      if (filtroEdificio && String(depto?.id_edificio) !== String(filtroEdificio)) return;

      const diasAtraso = fVenc
        ? Math.max(1, Math.floor((hoySinHora - fVenc) / (1000 * 60 * 60 * 24)))
        : 1;

      const key = String(c.id_contrato);
      if (!agrupadoContrato[key]) {
        const usr = usuariosMap[contrato.id_usuario];
        agrupadoContrato[key] = {
          idContrato: c.id_contrato,
          unidad: depto?.codigo || 'N/A',
          edificio: depto?.edNombre || 'Edificio',
          inquilino: usr?.nombreCompleto || 'Inquilino',
          telefono: usr?.telefono || '',
          ciNit: usr?.ci_nit || 'N/A',
          moneda: c.moneda || contrato.moneda || 'BOB',
          cuotasVencidas: 0,
          diasMaxMora: 0,
          deudaTotal: 0,
          conceptosLista: [],
        };
      }

      const item = agrupadoContrato[key];
      const monto = Number(c.monto || 0);
      const concNombre = conceptosMap[c.id_concepto] || c.descripcion || 'Cuota';

      item.cuotasVencidas += 1;
      item.diasMaxMora = Math.max(item.diasMaxMora, diasAtraso);
      item.deudaTotal += monto;
      item.conceptosLista.push(`${concNombre} (${c.periodo_mes}/${c.periodo_anio})`);
    });

    let lista = Object.values(agrupadoContrato).sort((a, b) => b.deudaTotal - a.deudaTotal);

    if (filtroSubEstado === '1_15') lista = lista.filter((x) => x.diasMaxMora <= 15);
    if (filtroSubEstado === '16_30') lista = lista.filter((x) => x.diasMaxMora > 15 && x.diasMaxMora <= 30);
    if (filtroSubEstado === 'MAS_30') lista = lista.filter((x) => x.diasMaxMora > 30);

    if (busqueda.trim()) {
      const t = busqueda.toLowerCase();
      lista = lista.filter(
        (x) =>
          x.unidad.toLowerCase().includes(t) ||
          x.inquilino.toLowerCase().includes(t) ||
          x.ciNit.toLowerCase().includes(t)
      );
    }

    const totalDeuda = lista.reduce((s, x) => s + x.deudaTotal, 0);
    const promedioDias =
      lista.length > 0 ? Math.round(lista.reduce((s, x) => s + x.diasMaxMora, 0) / lista.length) : 0;

    return {
      lista,
      totalDeuda,
      unidadesMora: lista.length,
      promedioDias,
    };
  }, [cobros, contratosMap, deptosMap, usuariosMap, conceptosMap, filtroEdificio, filtroSubEstado, busqueda, hoy]);

  // 4. OCUPACIÓN, CONTRATOS Y GARANTÍAS
  const datosOcupacion = useMemo(() => {
    const hoySinHora = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate());
    const en60Dias = new Date(hoySinHora);
    en60Dias.setDate(en60Dias.getDate() + 60);

    const contratoActivoPorDepto = {};
    contratos.forEach((c) => {
      const est = (c.estado || 'ACTIVO').toUpperCase();
      if (!['FINALIZADO', 'CANCELADO'].includes(est)) {
        contratoActivoPorDepto[Number(c.id_departamento)] = c;
      }
    });

    let filas = departamentos
      .filter((d) => !filtroEdificio || String(d.id_edificio) === String(filtroEdificio))
      .map((d) => {
        const idDep = Number(d.id_departamento || d.id);
        const info = deptosMap[idDep];
        const contrato = contratoActivoPorDepto[idDep];
        const usr = contrato ? usuariosMap[contrato.id_usuario] : null;
        const estadoUnidad = contrato ? 'OCUPADO' : (d.estado || 'DISPONIBLE').toUpperCase();

        const fFin = contrato ? parseFechaSinHora(contrato.fecha_fin) : null;
        const porVencer = Boolean(fFin && fFin >= hoySinHora && fFin <= en60Dias);
        const habitantesCount = Array.isArray(contrato?.habitantes) ? contrato.habitantes.length : 0;

        return {
          idDep,
          codigo: info?.codigo || `U-${idDep}`,
          edificio: info?.edNombre || 'Edificio',
          piso: d.piso || 1,
          numero: d.numero_departamento || d.numero || 'S/N',
          estadoUnidad,
          inquilino: usr?.nombreCompleto || '-',
          vigencia: contrato ? `${formatFechaDMY(contrato.fecha_inicio)} - ${formatFechaDMY(contrato.fecha_fin)}` : '-',
          canonMensual: contrato ? Number(contrato.monto_renta || 0) : Number(d.precio_alquiler || 0),
          garantia: contrato ? Number(contrato.garantia || 0) : 0,
          llaves: contrato ? Number(contrato.numero_llaves ?? 1) : 0,
          habitantesCount,
          porVencer,
          moneda: contrato?.moneda || 'BOB',
        };
      });

    const totalUnidades = filas.length;
    const ocupadas = filas.filter((f) => f.estadoUnidad === 'OCUPADO').length;
    const disponibles = totalUnidades - ocupadas;
    const porcentajeOcupacion = totalUnidades > 0 ? (ocupadas / totalUnidades) * 100 : 0;
    const totalGarantias = filas.reduce((s, f) => s + f.garantia, 0);
    const contratosPorVencer = filas.filter((f) => f.porVencer).length;

    if (filtroSubEstado === 'OCUPADO') filas = filas.filter((f) => f.estadoUnidad === 'OCUPADO');
    if (filtroSubEstado === 'DISPONIBLE') filas = filas.filter((f) => f.estadoUnidad !== 'OCUPADO');
    if (filtroSubEstado === 'POR_VENCER') filas = filas.filter((f) => f.porVencer);

    if (busqueda.trim()) {
      const t = busqueda.toLowerCase();
      filas = filas.filter(
        (f) => f.codigo.toLowerCase().includes(t) || f.inquilino.toLowerCase().includes(t)
      );
    }

    return {
      filas,
      totalUnidades,
      ocupadas,
      disponibles,
      porcentajeOcupacion,
      totalGarantias,
      contratosPorVencer,
    };
  }, [departamentos, contratos, deptosMap, usuariosMap, filtroEdificio, filtroSubEstado, busqueda, hoy]);

  // EXPORTAR EXCEL (CSV)
  const exportarExcelCSV = () => {
    let headers = [];
    let rows = [];
    let filename = 'Reporte_ResidencialOS.csv';

    if (tipoReporte === 'INGRESOS') {
      headers = ['Periodo', 'Edificio', 'Unidad', 'Inquilino', 'Concepto', 'Monto Facturado', 'Monto Cobrado', 'Metodo Pago', 'Nro Transaccion', 'Fecha Pago', 'Estado'];
      rows = datosIngresos.filas.map((f) => [
        f.periodo, f.edificio, f.unidad, f.inquilino, f.concepto,
        f.monto.toFixed(2), f.montoPagado.toFixed(2), f.metodoPago, f.numTransaccion, f.fechaPago, f.estado
      ]);
      filename = `Reporte_Ingresos_${filtroMes}_${filtroAnio}.csv`;
    } else if (tipoReporte === 'BALANCE') {
      headers = ['Edificio', 'Ingresos Cobrados (BOB)', 'Por Cobrar (BOB)', 'Mano de Obra Refacciones', 'Materiales Refacciones', 'Total Egresos Refacciones', 'Utilidad Neta (BOB)'];
      rows = datosBalance.filasEdificios.map((f) => [
        f.nombreEdificio, f.ingresosCobrados.toFixed(2), f.ingresosPendientes.toFixed(2),
        f.gastoManoObra.toFixed(2), f.gastoMaterial.toFixed(2), f.gastoRefaccionesTotal.toFixed(2), f.utilidadNeta.toFixed(2)
      ]);
      filename = `Balance_Ingresos_vs_Refacciones_${filtroMes}_${filtroAnio}.csv`;
    } else if (tipoReporte === 'MORA') {
      headers = ['Edificio', 'Unidad', 'Inquilino', 'CI/NIT', 'Telefono', 'Cuotas Vencidas', 'Dias Max Mora', 'Detalle Conceptos', 'Deuda Total'];
      rows = datosMora.lista.map((f) => [
        f.edificio, f.unidad, f.inquilino, f.ciNit, f.telefono,
        f.cuotasVencidas, f.diasMaxMora, f.conceptosLista.join(' | '), f.deudaTotal.toFixed(2)
      ]);
      filename = `Reporte_Cartera_Mora.csv`;
    } else {
      headers = ['Edificio', 'Codigo Unidad', 'Piso', 'Estado', 'Inquilino Titular', 'Vigencia Contrato', 'Canon Mensual', 'Garantia Custodia', 'Llaves', 'Habitantes'];
      rows = datosOcupacion.filas.map((f) => [
        f.edificio, f.codigo, f.piso, f.estadoUnidad, f.inquilino,
        f.vigencia, f.canonMensual.toFixed(2), f.garantia.toFixed(2), f.llaves, f.habitantesCount
      ]);
      filename = `Reporte_Ocupacion_Garantias.csv`;
    }

    const csvContent =
      '\uFEFF' +
      [headers, ...rows]
        .map((e) => e.map((val) => `"${String(val ?? '').replace(/"/g, '""')}"`).join(';'))
        .join('\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', filename);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    toast.success('Excel (CSV) descargado correctamente');
  };

  // EXPORTAR PDF NATIVO (sin jspdf-autotable)
  const exportarPDF = () => {
    const doc = new jsPDF('landscape');
    const titulos = {
      INGRESOS: 'REPORTE DE INGRESOS Y RECAUDACIÓN',
      BALANCE: 'BALANCE FINANCIERO: INGRESOS VS. REFACCIONES',
      MORA: 'REPORTE DE CARTERA EN MORA Y ATRASOS',
      OCUPACION: 'REPORTE DE OCUPACIÓN, CONTRATOS Y GARANTÍAS',
    };

    doc.setFontSize(14);
    doc.setFont('helvetica', 'bold');
    doc.text(titulos[tipoReporte] || 'REPORTE GERENCIAL', 14, 15);

    doc.setFontSize(9);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(100);
    const subtituloEd = filtroEdificio ? edificiosMap[filtroEdificio]?.nombre : 'Todos los edificios';
    doc.text(
      `Edificio: ${subtituloEd}  |  Emitido el: ${new Date().toLocaleDateString('es-BO')}`,
      14,
      21
    );

    let columnas = [];
    let filas = [];

    if (tipoReporte === 'INGRESOS') {
      columnas = [
        { header: 'Periodo', w: 20 },
        { header: 'Unidad', w: 28 },
        { header: 'Inquilino', w: 54 },
        { header: 'Concepto', w: 46 },
        { header: 'Facturado', w: 25 },
        { header: 'Cobrado', w: 25 },
        { header: 'Método', w: 30 },
        { header: 'Estado', w: 38 },
      ];
      filas = datosIngresos.filas.map((f) => [
        f.periodo, f.unidad, f.inquilino, f.concepto,
        f.monto.toFixed(2), f.montoPagado.toFixed(2), f.metodoPago, f.estado
      ]);
    } else if (tipoReporte === 'BALANCE') {
      columnas = [
        { header: 'Edificio', w: 52 },
        { header: 'Ingresos Cobrados', w: 36 },
        { header: 'X Cobrar', w: 34 },
        { header: 'Mano de Obra', w: 34 },
        { header: 'Materiales', w: 34 },
        { header: 'Total Refacciones', w: 38 },
        { header: 'Utilidad Neta', w: 38 },
      ];
      filas = datosBalance.filasEdificios.map((f) => [
        f.nombreEdificio,
        `${f.ingresosCobrados.toFixed(2)} BOB`,
        `${f.ingresosPendientes.toFixed(2)} BOB`,
        `${f.gastoManoObra.toFixed(2)} BOB`,
        `${f.gastoMaterial.toFixed(2)} BOB`,
        `${f.gastoRefaccionesTotal.toFixed(2)} BOB`,
        `${f.utilidadNeta.toFixed(2)} BOB`,
      ]);
    } else if (tipoReporte === 'MORA') {
      columnas = [
        { header: 'Unidad', w: 28 },
        { header: 'Edificio', w: 40 },
        { header: 'Inquilino', w: 56 },
        { header: 'Teléfono', w: 30 },
        { header: 'Cuotas', w: 20 },
        { header: 'Atraso', w: 26 },
        { header: 'Deuda Total', w: 38 },
      ];
      filas = datosMora.lista.map((f) => [
        f.unidad, f.edificio, f.inquilino, f.telefono || '-',
        String(f.cuotasVencidas), `${f.diasMaxMora} días`, `${f.deudaTotal.toFixed(2)} ${f.moneda}`
      ]);
    } else {
      columnas = [
        { header: 'Unidad', w: 28 },
        { header: 'Edificio', w: 38 },
        { header: 'Estado', w: 26 },
        { header: 'Inquilino Titular', w: 54 },
        { header: 'Vigencia', w: 48 },
        { header: 'Canon', w: 26 },
        { header: 'Garantía', w: 26 },
        { header: 'Llaves', w: 20 },
      ];
      filas = datosOcupacion.filas.map((f) => [
        f.codigo, f.edificio, f.estadoUnidad, f.inquilino, f.vigencia,
        f.canonMensual.toFixed(2), f.garantia.toFixed(2), String(f.llaves)
      ]);
    }

    let y = 28;
    const dibujarEncabezado = () => {
      doc.setFillColor(15, 23, 42);
      doc.rect(14, y, 268, 7, 'F');
      doc.setTextColor(255, 255, 255);
      doc.setFontSize(8);
      doc.setFont('helvetica', 'bold');
      let x = 16;
      columnas.forEach((col) => {
        doc.text(col.header, x, y + 4.8);
        x += col.w;
      });
      y += 9;
      doc.setTextColor(30, 41, 59);
      doc.setFont('helvetica', 'normal');
    };

    dibujarEncabezado();

    filas.forEach((fila, idx) => {
      if (y > 192) {
        doc.addPage();
        y = 16;
        dibujarEncabezado();
      }
      if (idx % 2 === 1) {
        doc.setFillColor(248, 250, 252);
        doc.rect(14, y - 4, 268, 6.5, 'F');
      }
      let x = 16;
      fila.forEach((celda, cIdx) => {
        const texto = String(celda ?? '').slice(0, 28);
        doc.text(texto, x, y);
        x += columnas[cIdx].w;
      });
      y += 6.5;
    });

    doc.save(`${tipoReporte}_ResidencialOS.pdf`);
    toast.success('Reporte PDF descargado');
  };

  if (loading) {
    return (
      <div className="bg-white rounded-2xl shadow-sm border border-slate-100 p-16 flex flex-col items-center justify-center text-slate-400 gap-3">
        <Loader2 size={32} className="animate-spin text-blue-600" />
        <span className="text-sm font-semibold">Consolidando métricas financieras y operativas...</span>
      </div>
    );
  }

  // Renderizado exclusivo para la Planilla Detallada por Edificio y Mes
  if (tipoReporte === 'PLANILLA') {
    return (
      <div className="bg-white rounded-2xl shadow-sm border border-slate-100 p-5 md:p-7 animate-fade-in">
        <PlanillaIngresosDetallada
          edificios={edificios}
          departamentos={departamentos}
          contratos={contratos}
          cobros={cobros}
          pagos={pagos}
          usuariosMap={usuariosMap}
          conceptosMap={conceptosMap}
        />
      </div>
    );
  }

  return (
    <div className="bg-white rounded-2xl shadow-sm border border-slate-100 p-5 md:p-7 space-y-6 animate-fade-in">
      
      {/* BARRA SUPERIOR DE FILTROS Y EXPORTACIÓN */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4 pb-5 border-b border-slate-100">
        <div className="flex flex-wrap items-center gap-2.5">
          {/* Filtro Edificio */}
          <div className="relative flex items-center">
            <Building size={15} className="absolute left-3 text-slate-400 pointer-events-none" />
            <select
              value={filtroEdificio}
              onChange={(e) => setFiltroEdificio(e.target.value)}
              className="py-2 pl-8 pr-6 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-700 outline-none focus:border-blue-600 cursor-pointer"
            >
              <option value="">Todos los Edificios</option>
              {edificios.map((ed) => (
                <option key={ed.id_edificio || ed.id} value={ed.id_edificio || ed.id}>
                  {ed.nombre}
                </option>
              ))}
            </select>
          </div>

          {/* Filtros de Mes y Año (aplican a Ingresos y Balance) */}
          {(tipoReporte === 'INGRESOS' || tipoReporte === 'BALANCE') && (
            <>
              <div className="relative flex items-center">
                <Calendar size={15} className="absolute left-3 text-slate-400 pointer-events-none" />
                <select
                  value={filtroMes}
                  onChange={(e) => setFiltroMes(e.target.value)}
                  className="py-2 pl-8 pr-6 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-700 outline-none focus:border-blue-600 cursor-pointer"
                >
                  <option value="TODOS">Todos los Meses</option>
                  {MESES_NOMBRE.map((m, idx) => (
                    <option key={m} value={String(idx + 1)}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>

              <select
                value={filtroAnio}
                onChange={(e) => setFiltroAnio(e.target.value)}
                className="py-2 px-3 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-700 outline-none focus:border-blue-600 cursor-pointer"
              >
                <option value="TODOS">Todos los Años</option>
                {aniosDisponibles.map((a) => (
                  <option key={a} value={String(a)}>
                    {a}
                  </option>
                ))}
              </select>
            </>
          )}

          {/* Sub-filtro específico según reporte */}
          <select
            value={filtroSubEstado}
            onChange={(e) => setFiltroSubEstado(e.target.value)}
            className="py-2 px-3 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-700 outline-none focus:border-blue-600 cursor-pointer"
          >
            {tipoReporte === 'INGRESOS' && (
              <>
                <option value="TODOS">Todos los Cobros</option>
                <option value="COBRADOS">Solo Cobrados (Confirmado / Recibo)</option>
                <option value="PENDIENTES">Solo Pendientes / En Mora</option>
              </>
            )}
            {tipoReporte === 'BALANCE' && (
              <>
                <option value="TODOS">Todas las Refacciones</option>
                <option value="FINALIZADAS">Solo Refacciones Finalizadas</option>
              </>
            )}
            {tipoReporte === 'MORA' && (
              <>
                <option value="TODOS">Todos los Atrasos</option>
                <option value="1_15">1 a 15 días de mora</option>
                <option value="16_30">16 a 30 días de mora</option>
                <option value="MAS_30">Más de 30 días de mora</option>
              </>
            )}
            {tipoReporte === 'OCUPACION' && (
              <>
                <option value="TODOS">Todas las Unidades</option>
                <option value="OCUPADO">Solo Ocupadas</option>
                <option value="DISPONIBLE">Solo Disponibles</option>
                <option value="POR_VENCER">Contratos por Vencer (≤ 60 días)</option>
              </>
            )}
          </select>

          {/* Buscador rápido */}
          {tipoReporte !== 'BALANCE' && (
            <div className="flex items-center bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5">
              <Search size={14} className="text-slate-400" />
              <input
                type="text"
                placeholder="Buscar unidad o inquilino..."
                value={busqueda}
                onChange={(e) => setBusqueda(e.target.value)}
                className="bg-transparent border-none outline-none ml-2 text-xs font-medium text-slate-800 w-40"
              />
            </div>
          )}
        </div>

        {/* Botones Exportar */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={exportarExcelCSV}
            className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-extrabold flex items-center gap-1.5 shadow-sm transition-all cursor-pointer"
          >
            <FileSpreadsheet size={15} /> Excel
          </button>
          <button
            type="button"
            onClick={exportarPDF}
            className="px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-extrabold flex items-center gap-1.5 shadow-sm transition-all cursor-pointer"
          >
            <FileText size={15} /> PDF
          </button>
        </div>
      </div>

      {/* REPORTE 1: INGRESOS Y RECAUDACIÓN */}
      {tipoReporte === 'INGRESOS' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-4 bg-slate-50 border border-slate-200 rounded-2xl">
              <span className="text-xs font-bold text-slate-400 uppercase block">Total Facturado</span>
              <p className="text-2xl font-black text-slate-800 mt-1">{datosIngresos.totalFacturado.toFixed(2)} BOB</p>
            </div>
            <div className="p-4 bg-emerald-50/70 border border-emerald-200 rounded-2xl">
              <span className="text-xs font-bold text-emerald-700 uppercase block">Total Cobrado</span>
              <p className="text-2xl font-black text-emerald-700 mt-1">{datosIngresos.totalCobrado.toFixed(2)} BOB</p>
            </div>
            <div className="p-4 bg-blue-50/70 border border-blue-200 rounded-2xl">
              <span className="text-xs font-bold text-blue-700 uppercase block">Saldo X Cobrar</span>
              <p className="text-2xl font-black text-blue-700 mt-1">{datosIngresos.totalPendiente.toFixed(2)} BOB</p>
            </div>
            <div className="p-4 bg-amber-50/70 border border-amber-200 rounded-2xl">
              <span className="text-xs font-bold text-amber-700 uppercase block">Efectividad Cobranza</span>
              <p className="text-2xl font-black text-amber-700 mt-1">{datosIngresos.tasaCobranza.toFixed(1)}%</p>
            </div>
          </div>

          {datosIngresos.resumenConceptos.length > 0 && (
            <div className="flex flex-wrap gap-3">
              {datosIngresos.resumenConceptos.map(([nombre, vals]) => (
                <div key={nombre} className="px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs">
                  <span className="font-extrabold text-slate-700">{nombre}: </span>
                  <span className="text-emerald-700 font-black">{vals.cobrado.toFixed(2)}</span>
                  <span className="text-slate-400"> / {vals.facturado.toFixed(2)} BOB</span>
                </div>
              ))}
            </div>
          )}

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[820px]">
              <thead>
                <tr className="border-b border-slate-100 text-xs font-bold text-slate-400 uppercase tracking-wider">
                  <th className="py-3 px-3">Periodo</th>
                  <th className="py-3 px-3">Unidad / Inquilino</th>
                  <th className="py-3 px-3">Concepto</th>
                  <th className="py-3 px-3">Facturado</th>
                  <th className="py-3 px-3">Cobrado</th>
                  <th className="py-3 px-3">Método / Transacción</th>
                  <th className="py-3 px-3">Fecha Pago</th>
                  <th className="py-3 px-3">Estado</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {datosIngresos.filas.length > 0 ? (
                  datosIngresos.filas.map((f) => (
                    <tr key={f.idCobro} className="hover:bg-slate-50/80">
                      <td className="py-3 px-3 font-bold text-slate-700">{f.periodo}</td>
                      <td className="py-3 px-3">
                        <span className="px-1.5 py-0.5 bg-slate-900 text-white font-mono text-[10px] font-extrabold rounded mr-1.5">
                          {f.unidad}
                        </span>
                        <span className="font-bold text-slate-800">{f.inquilino}</span>
                      </td>
                      <td className="py-3 px-3 font-semibold text-slate-600">{f.concepto}</td>
                      <td className="py-3 px-3 font-bold text-slate-700">{f.monto.toFixed(2)}</td>
                      <td className="py-3 px-3 font-black text-emerald-700">{f.montoPagado.toFixed(2)}</td>
                      <td className="py-3 px-3 text-slate-600">
                        {f.metodoPago} {f.numTransaccion !== '-' && `(${f.numTransaccion})`}
                      </td>
                      <td className="py-3 px-3 text-slate-500">{f.fechaPago}</td>
                      <td className="py-3 px-3">
                        <span
                          className={`px-2 py-0.5 rounded-md font-bold border ${
                            f.estado === 'Recibo Enviado'
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : f.estado === 'Pago Confirmado'
                              ? 'bg-amber-50 text-amber-700 border-amber-200'
                              : f.estado === 'En Mora'
                              ? 'bg-red-50 text-red-700 border-red-200'
                              : 'bg-blue-50 text-blue-700 border-blue-200'
                          }`}
                        >
                          {f.estado}
                        </span>
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan="8" className="text-center py-10 text-slate-400">
                      No hay registros de cobros para los filtros seleccionados.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* REPORTE 2: BALANCE (INGRESOS VS REFACCIONES) */}
      {tipoReporte === 'BALANCE' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-4 bg-emerald-50/70 border border-emerald-200 rounded-2xl">
              <span className="text-xs font-bold text-emerald-700 uppercase block">Ingresos Cobrados</span>
              <p className="text-2xl font-black text-emerald-700 mt-1">{datosBalance.totalIngresos.toFixed(2)} BOB</p>
            </div>
            <div className="p-4 bg-red-50/70 border border-red-200 rounded-2xl">
              <span className="text-xs font-bold text-red-700 uppercase block">Egresos Refacciones</span>
              <p className="text-2xl font-black text-red-700 mt-1">{datosBalance.totalEgresos.toFixed(2)} BOB</p>
            </div>
            <div className={`p-4 border rounded-2xl ${datosBalance.utilidadNetaGlobal >= 0 ? 'bg-blue-50/70 border-blue-200' : 'bg-red-100 border-red-300'}`}>
              <span className="text-xs font-bold text-slate-700 uppercase block">Utilidad Neta Real</span>
              <p className={`text-2xl font-black mt-1 ${datosBalance.utilidadNetaGlobal >= 0 ? 'text-blue-700' : 'text-red-700'}`}>
                {datosBalance.utilidadNetaGlobal.toFixed(2)} BOB
              </p>
            </div>
            <div className="p-4 bg-slate-50 border border-slate-200 rounded-2xl">
              <span className="text-xs font-bold text-slate-400 uppercase block">Margen Operativo</span>
              <p className="text-2xl font-black text-slate-800 mt-1">{datosBalance.margenNeto.toFixed(1)}%</p>
            </div>
          </div>

          <div>
            <h4 className="text-xs font-extrabold text-slate-500 uppercase tracking-wider mb-3 flex items-center gap-1.5">
              <Scale size={14} className="text-emerald-600" /> Consolidado Financiero por Edificio
            </h4>
            <div className="overflow-x-auto border border-slate-200 rounded-2xl">
              <table className="w-full text-left border-collapse min-w-[760px]">
                <thead className="bg-slate-900 text-slate-300 text-xs uppercase">
                  <tr>
                    <th className="py-3.5 px-4">Edificio</th>
                    <th className="py-3.5 px-4">Ingresos Cobrados</th>
                    <th className="py-3.5 px-4">Saldo X Cobrar</th>
                    <th className="py-3.5 px-4">Mano de Obra</th>
                    <th className="py-3.5 px-4">Materiales</th>
                    <th className="py-3.5 px-4">Total Refacciones</th>
                    <th className="py-3.5 px-4 text-right">Utilidad Neta</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {datosBalance.filasEdificios.map((ed) => (
                    <tr key={ed.nombreEdificio} className="hover:bg-slate-50">
                      <td className="py-3.5 px-4 font-extrabold text-slate-800">{ed.nombreEdificio}</td>
                      <td className="py-3.5 px-4 font-bold text-emerald-700">{ed.ingresosCobrados.toFixed(2)} BOB</td>
                      <td className="py-3.5 px-4 font-semibold text-blue-600">{ed.ingresosPendientes.toFixed(2)} BOB</td>
                      <td className="py-3.5 px-4 text-slate-600">{ed.gastoManoObra.toFixed(2)} BOB</td>
                      <td className="py-3.5 px-4 text-slate-600">{ed.gastoMaterial.toFixed(2)} BOB</td>
                      <td className="py-3.5 px-4 font-bold text-red-600">
                        -{ed.gastoRefaccionesTotal.toFixed(2)} BOB ({ed.cantidadRefacciones})
                      </td>
                      <td className={`py-3.5 px-4 text-right font-black text-sm ${ed.utilidadNeta >= 0 ? 'text-slate-900' : 'text-red-600'}`}>
                        {ed.utilidadNeta.toFixed(2)} BOB
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {datosBalance.refaccionesDetalle.length > 0 && (
            <div>
              <h4 className="text-xs font-extrabold text-slate-500 uppercase tracking-wider mb-3 flex items-center gap-1.5">
                <Wrench size={14} className="text-amber-600" /> Detalle de Gastos en Refacciones del Periodo
              </h4>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse min-w-[740px]">
                  <thead>
                    <tr className="border-b border-slate-100 text-xs font-bold text-slate-400 uppercase">
                      <th className="py-2.5 px-3">Fecha</th>
                      <th className="py-2.5 px-3">Edificio / Unidad</th>
                      <th className="py-2.5 px-3">Trabajo / Refacción</th>
                      <th className="py-2.5 px-3">Proveedor</th>
                      <th className="py-2.5 px-3">Mano Obra</th>
                      <th className="py-2.5 px-3">Material</th>
                      <th className="py-2.5 px-3">Total</th>
                      <th className="py-2.5 px-3">Estado</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    {datosBalance.refaccionesDetalle.map((r) => (
                      <tr key={r.id} className="hover:bg-slate-50">
                        <td className="py-2.5 px-3 text-slate-500">{r.fecha}</td>
                        <td className="py-2.5 px-3 font-bold text-slate-700">{r.edificio} • {r.unidad}</td>
                        <td className="py-2.5 px-3 font-semibold text-slate-800">{r.titulo}</td>
                        <td className="py-2.5 px-3 text-slate-600">{r.proveedor}</td>
                        <td className="py-2.5 px-3 text-slate-600">{r.manoObra.toFixed(2)}</td>
                        <td className="py-2.5 px-3 text-slate-600">{r.material.toFixed(2)}</td>
                        <td className="py-2.5 px-3 font-black text-red-600">{r.total.toFixed(2)} BOB</td>
                        <td className="py-2.5 px-3 font-bold text-slate-600">{r.estado}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* REPORTE 3: CARTERA EN MORA */}
      {tipoReporte === 'MORA' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="p-4 bg-red-50/70 border border-red-200 rounded-2xl">
              <span className="text-xs font-bold text-red-700 uppercase block">Deuda Total en Mora</span>
              <p className="text-2xl font-black text-red-700 mt-1">{datosMora.totalDeuda.toFixed(2)} BOB</p>
            </div>
            <div className="p-4 bg-amber-50/70 border border-amber-200 rounded-2xl">
              <span className="text-xs font-bold text-amber-700 uppercase block">Contratos / Unidades en Mora</span>
              <p className="text-2xl font-black text-amber-700 mt-1">{datosMora.unidadesMora}</p>
            </div>
            <div className="p-4 bg-slate-50 border border-slate-200 rounded-2xl">
              <span className="text-xs font-bold text-slate-500 uppercase block">Promedio Días de Atraso</span>
              <p className="text-2xl font-black text-slate-800 mt-1">{datosMora.promedioDias} días</p>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[800px]">
              <thead>
                <tr className="border-b border-slate-100 text-xs font-bold text-slate-400 uppercase">
                  <th className="py-3 px-3">Unidad / Edificio</th>
                  <th className="py-3 px-3">Inquilino Titular</th>
                  <th className="py-3 px-3">Contacto</th>
                  <th className="py-3 px-3">Cuotas</th>
                  <th className="py-3 px-3">Atraso Máx.</th>
                  <th className="py-3 px-3">Conceptos Vencidos</th>
                  <th className="py-3 px-3 text-right">Saldo Adeudado</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {datosMora.lista.length > 0 ? (
                  datosMora.lista.map((m) => (
                    <tr key={m.idContrato} className="hover:bg-red-50/30">
                      <td className="py-3.5 px-3">
                        <span className="px-1.5 py-0.5 bg-slate-900 text-white font-mono text-[10px] font-extrabold rounded mr-1.5">
                          {m.unidad}
                        </span>
                        <span className="text-slate-600 font-semibold">{m.edificio}</span>
                      </td>
                      <td className="py-3.5 px-3 font-extrabold text-slate-800">{m.inquilino}</td>
                      <td className="py-3.5 px-3">
                        {m.telefono ? (
                          <a
                            href={`https://wa.me/591${m.telefono.replace(/\D/g, '')}`}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 px-2.5 py-1 bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-lg font-bold hover:bg-emerald-100"
                          >
                            <Phone size={12} /> {m.telefono}
                          </a>
                        ) : (
                          <span className="text-slate-400">Sin teléfono</span>
                        )}
                      </td>
                      <td className="py-3.5 px-3 font-bold text-slate-700">{m.cuotasVencidas}</td>
                      <td className="py-3.5 px-3">
                        <span className="px-2 py-0.5 bg-red-100 text-red-700 font-extrabold rounded-md">
                          {m.diasMaxMora} días
                        </span>
                      </td>
                      <td className="py-3.5 px-3 text-slate-600 max-w-xs truncate" title={m.conceptosLista.join(', ')}>
                        {m.conceptosLista.join(', ')}
                      </td>
                      <td className="py-3.5 px-3 text-right font-black text-red-700 text-sm">
                        {m.deudaTotal.toFixed(2)} {m.moneda}
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan="7" className="text-center py-12 text-emerald-600 font-bold">
                      ¡Excelente! No existen unidades con cuotas en mora bajo los filtros actuales.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* REPORTE 4: OCUPACIÓN, CONTRATOS Y GARANTÍAS */}
      {tipoReporte === 'OCUPACION' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-4 bg-blue-50/70 border border-blue-200 rounded-2xl">
              <span className="text-xs font-bold text-blue-700 uppercase block">Tasa de Ocupación</span>
              <p className="text-2xl font-black text-blue-700 mt-1">
                {datosOcupacion.porcentajeOcupacion.toFixed(1)}% ({datosOcupacion.ocupadas}/{datosOcupacion.totalUnidades})
              </p>
            </div>
            <div className="p-4 bg-emerald-50/70 border border-emerald-200 rounded-2xl">
              <span className="text-xs font-bold text-emerald-700 uppercase block">Unidades Disponibles</span>
              <p className="text-2xl font-black text-emerald-700 mt-1">{datosOcupacion.disponibles}</p>
            </div>
            <div className="p-4 bg-slate-50 border border-slate-200 rounded-2xl">
              <span className="text-xs font-bold text-slate-500 uppercase block">Garantías en Custodia</span>
              <p className="text-2xl font-black text-slate-900 mt-1">{datosOcupacion.totalGarantias.toFixed(2)} BOB</p>
            </div>
            <div className="p-4 bg-amber-50/70 border border-amber-200 rounded-2xl">
              <span className="text-xs font-bold text-amber-700 uppercase block">Por Vencer (≤ 60 días)</span>
              <p className="text-2xl font-black text-amber-700 mt-1">{datosOcupacion.contratosPorVencer}</p>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[840px]">
              <thead>
                <tr className="border-b border-slate-100 text-xs font-bold text-slate-400 uppercase">
                  <th className="py-3 px-3">Unidad</th>
                  <th className="py-3 px-3">Edificio / Piso</th>
                  <th className="py-3 px-3">Estado</th>
                  <th className="py-3 px-3">Inquilino Titular</th>
                  <th className="py-3 px-3">Vigencia Contrato</th>
                  <th className="py-3 px-3">Canon Mensual</th>
                  <th className="py-3 px-3">Garantía</th>
                  <th className="py-3 px-3 text-center">Llaves / Hab.</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {datosOcupacion.filas.map((u) => (
                  <tr key={u.idDep} className="hover:bg-slate-50">
                    <td className="py-3 px-3">
                      <span className="px-2 py-0.5 bg-slate-900 text-white font-mono text-[11px] font-extrabold rounded">
                        {u.codigo}
                      </span>
                    </td>
                    <td className="py-3 px-3 font-semibold text-slate-700">
                      {u.edificio} • Piso {u.piso}
                    </td>
                    <td className="py-3 px-3">
                      <span
                        className={`px-2 py-0.5 rounded-md font-bold border ${
                          u.estadoUnidad === 'OCUPADO'
                            ? 'bg-blue-50 text-blue-700 border-blue-200'
                            : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        }`}
                      >
                        {u.estadoUnidad}
                      </span>
                      {u.porVencer && (
                        <span className="ml-1.5 px-1.5 py-0.5 bg-amber-100 text-amber-800 rounded font-extrabold text-[10px]">
                          POR VENCER
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-3 font-extrabold text-slate-800">{u.inquilino}</td>
                    <td className="py-3 px-3 text-slate-600">{u.vigencia}</td>
                    <td className="py-3 px-3 font-bold text-slate-800">
                      {u.canonMensual.toFixed(2)} {u.moneda}
                    </td>
                    <td className="py-3 px-3 font-black text-slate-900">
                      {u.garantia.toFixed(2)} {u.moneda}
                    </td>
                    <td className="py-3 px-3 text-center font-bold text-slate-600">
                      {u.llaves} / {u.habitantesCount}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

    </div>
  );
}