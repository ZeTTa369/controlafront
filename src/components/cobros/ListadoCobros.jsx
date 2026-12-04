import { useState, useEffect, useMemo } from 'react';
import { 
  Search, 
  User, 
  Calendar, 
  CheckCircle2, 
  Loader2, 
  X, 
  Home, 
  Building2, 
  ArrowUpRight, 
  Wallet, 
  Clock, 
  Printer, 
  Lock, 
  Unlock,
  CreditCard, 
  Sliders, 
  FileX2, 
  AlertTriangle,
  MessageCircle,
  Edit3,
  Save,
  Phone
} from 'lucide-react';
import toast from 'react-hot-toast';
import { BASE_URL, getAuthHeaders, handleResponse } from '../../api/config';
import { listarCobros, pagarCobro, actualizarCobrosLote, subirReciboImagenCloudinary } from '../../services/cobroPagoService';
import { listarContratos, finalizarContrato } from '../../services/contratoService';
import { listarUsuarios } from '../../services/usuarioService';
import { Recibo } from './Recibo';
import { generarReciboImagen } from './generarReciboImagen';
import { generarCodigoDepartamento } from '../utils/codigoDepartamento';

const MESES = [
  '', 'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 
  'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'
];

// Formateo seguro de fecha a formato DD/MM/YYYY
const formatFechaDMY = (strFecha) => {
  if (!strFecha) return 'N/A';
  try {
    const soloFecha = String(strFecha).split('T')[0];
    const [y, m, d] = soloFecha.split('-');
    if (!y || !m || !d) return strFecha;
    return `${d}/${m}/${y}`;
  } catch (e) {
    return strFecha;
  }
};

// Obtener fecha local actual en formato YYYY-MM-DD
const getHoyLocalISO = () => {
  const hoy = new Date();
  const y = hoy.getFullYear();
  const m = String(hoy.getMonth() + 1).padStart(2, '0');
  const d = String(hoy.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

// Calculo del dia limite de pago segun la fecha de inicio del contrato (regla del multiplo de 5)
const calcularDiaLimiteContrato = (fechaInicioStr) => {
  if (!fechaInicioStr) return 5;
  try {
    const soloFecha = String(fechaInicioStr).split('T')[0];
    const [y, m, d] = soloFecha.split('-').map(Number);
    if (!y || !m || !d) return 5;

    if (d >= 30) return 5;
    const diasEnElMes = new Date(y, m, 0).getDate();
    let diaFin = Math.ceil(d / 5) * 5;
    if (diaFin === d) diaFin = d + 5;
    if (diaFin > diasEnElMes) diaFin = diasEnElMes;
    return diaFin;
  } catch (e) {
    return 5;
  }
};

// Obtener fecha de vencimiento real en formato YYYY-MM-DD para una cuota
const getFechaVencimientoRealISO = (cobro, fechaInicioContratoStr) => {
  const mes = Number(cobro.periodo_mes);
  const anio = Number(cobro.periodo_anio);

  if (mes && anio && fechaInicioContratoStr) {
    const diaLimite = calcularDiaLimiteContrato(fechaInicioContratoStr);
    const ultimoDiaMes = new Date(anio, mes, 0).getDate();
    const diaFinal = Math.min(diaLimite, ultimoDiaMes);
    return `${anio}-${String(mes).padStart(2, '0')}-${String(diaFinal).padStart(2, '0')}`;
  }

  return cobro.fecha_vencimiento ? String(cobro.fecha_vencimiento).split('T')[0] : null;
};

export function ListadoCobros() {
  const [loading, setLoading] = useState(true);
  const [cobros, setCobros] = useState([]);
  const [contratos, setContratos] = useState([]);
  const [edificios, setEdificios] = useState([]);
  const [departamentosMap, setDepartamentosMap] = useState({});
  const [conceptosMap, setConceptosMap] = useState({});
  const [usuariosMap, setUsuariosMap] = useState({});
  const [edificiosMap, setEdificiosMap] = useState({});

  // Estados de filtrado
  const [busqueda, setBusqueda] = useState('');
  const [filtroEdificio, setFiltroEdificio] = useState('');
  const [tabEstado, setTabEstado] = useState('TODOS');

  // Modal principal: Contrato activo en visualizacion
  const [contratoActivoId, setContratoActivoId] = useState(null);

  // Fecha manual para emision de recibos
  const [fechaReciboManual, setFechaReciboManual] = useState(getHoyLocalISO());

  // Submodal: Finalizar contrato anticipadamente
  const [modalFinalizarAbierto, setModalFinalizarAbierto] = useState(false);
  const [fechaFinalizacion, setFechaFinalizacion] = useState(getHoyLocalISO());
  const [finalizandoContrato, setFinalizandoContrato] = useState(false);

  // Submodal: Cobro individual y ajuste de excepcion
  const [cobroAPagar, setCobroAPagar] = useState(null);
  const [submittingPago, setSubmittingPago] = useState(false);
  
  // Estado del formulario de pago y configuracion de ajustes
  const [formPago, setFormPago] = useState({
    monto: '',
    metodo_pago: 'EFECTIVO',
    comprobante: '',
    aplicarAjuste: false,
    tipoAjuste: 'DIAS',
    diasPresentes: 15,
    personasAjustadas: 1,
    montoAjustadoManual: '',
    motivoAjuste: ''
  });

  // Estado para impresion de recibo
  const [reciboData, setReciboData] = useState(null);

  // Estados para envio por WhatsApp
  const [modalWhatsappData, setModalWhatsappData] = useState(null);
  const [subiendoImagenWhatsapp, setSubiendoImagenWhatsapp] = useState(false);

  // Estados para desbloquear y editar precios de un mes
  const [mesEditandoClave, setMesEditandoClave] = useState(null);
  const [montosEditadosMap, setMontosEditadosMap] = useState({});
  const [motivoEdicionMes, setMotivoEdicionMes] = useState('');
  const [guardandoEdicionMes, setGuardandoEdicionMes] = useState(false);

  useEffect(() => {
    cargarDatos();
  }, []);

  // Carga inicial de datos mediante servicios y catalogos
  const cargarDatos = async () => {
    setLoading(true);
    try {
      const [
        dataCobros, 
        dataContratos, 
        dataUsers, 
        resConceptos, 
        resDeptos, 
        resEdificios
      ] = await Promise.all([
        listarCobros(),
        listarContratos().catch(() => []),
        listarUsuarios().catch(() => []),
        fetch(`${BASE_URL}/conceptos`, { headers: getAuthHeaders() }).then(handleResponse).catch(() => []),
        fetch(`${BASE_URL}/departamentos`, { headers: getAuthHeaders() }).then(handleResponse).catch(() => []),
        fetch(`${BASE_URL}/edificios`, { headers: getAuthHeaders() }).then(handleResponse).catch(() => []),
      ]);

      // Mapeo de conceptos
      const mapC = {};
      if (Array.isArray(resConceptos)) {
        resConceptos.forEach(c => { mapC[c.id_concepto || c.id] = c.nombre; });
      }
      setConceptosMap(mapC);

      // Mapeo de edificios
      const mapEd = {};
      if (Array.isArray(resEdificios)) {
        resEdificios.forEach(e => { 
          const id = e.id_edificio || e.id;
          mapEd[id] = {
            id,
            nombre: e.nombre || 'Edificio',
            direccion: e.direccion || 'Direccion no especificada',
            ciudad: e.ciudad || 'Cochabamba',
            provincia: e.provincia || 'Cercado'
          }; 
        });
      }
      setEdificios(Array.isArray(resEdificios) ? resEdificios : []);
      setEdificiosMap(mapEd);

      // Mapeo de departamentos
      const mapDep = {};
      if (Array.isArray(resDeptos)) {
        resDeptos.forEach(d => {
          mapDep[d.id_departamento || d.id] = {
            id_edificio: d.id_edificio,
            numero: d.numero_departamento || d.numero || 'S/N',
            piso: d.piso || 1,
            bloque: d.bloque || '',
            tipo: d.tipo_inmueble || 'Departamento',
          };
        });
      }
      setDepartamentosMap(mapDep);

      // Mapeo de usuarios (nombre + telefono para WhatsApp)
      const mapUsr = {};
      if (Array.isArray(dataUsers)) {
        dataUsers.forEach(u => {
          const nombre = `${u.nombre || ''} ${u.primer_apellido || ''} ${u.segundo_apellido || ''}`.trim();
          mapUsr[u.id_usuario || u.id] = {
            nombre: nombre || 'Inquilino',
            telefono: u.telefono || u.celular || ''
          };
        });
      }
      setUsuariosMap(mapUsr);

      setContratos(Array.isArray(dataContratos) ? dataContratos : []);
      setCobros(Array.isArray(dataCobros) ? dataCobros : []);
    } catch (error) {
      console.error('Error cargando datos de cobros:', error);
      toast.error('No se pudieron cargar los registros de cobranza');
    } finally {
      setLoading(false);
    }
  };

  // Calculo consolidado por tarjeta de contrato
  const tarjetasContratos = useMemo(() => {
    const hoyStr = getHoyLocalISO();

    return contratos.map(con => {
      const idContrato = con.id_contrato || con.id;
      const depto = departamentosMap[con.id_departamento] || {};
      const idEdificio = depto.id_edificio || con.id_edificio;
      const edInfo = edificiosMap[idEdificio] || {};
      const nombreEdificio = edInfo.nombre || 'Edificio';
      const direccionEdificio = edInfo.direccion || con.direccion || '';
      const usrInfo = usuariosMap[con.id_usuario] || {};
      const nombreInquilino = usrInfo.nombre || 'Inquilino';
      const telefonoInquilino = con.telefono || usrInfo.telefono || '';
      const estadoContrato = (con.estado || 'ACTIVO').toUpperCase();

      const deptoNumero = depto.numero || 'S/N';
      const deptoPiso = depto.piso || 1;
      const deptoBloque = depto.bloque || '';
      const codigoUnidad = generarCodigoDepartamento({
        nombreEdificio,
        piso: deptoPiso,
        numeroDepartamento: deptoNumero,
        bloque: deptoBloque,
      });

      const cobrosContrato = cobros.filter(c => Number(c.id_contrato) === Number(idContrato));

      let totalDeuda = 0;
      let totalPagado = 0;
      let cuotasPendientesCount = 0;
      let tieneMora = false;
      let proximoVencimiento = null;

      cobrosContrato.forEach(c => {
        const monto = Number(c.monto || 0);
        const esPagado = (c.estado || '').toUpperCase() === 'PAGADO';
        const saldo = esPagado ? 0 : Math.max(0, Number(c.saldo_pendiente ?? monto));
        const fechaVenc = getFechaVencimientoRealISO(c, con.fecha_inicio);

        if (esPagado) {
          totalPagado += monto;
        } else {
          totalDeuda += saldo;
          cuotasPendientesCount++;

          if (fechaVenc && fechaVenc < hoyStr) tieneMora = true;
          if (fechaVenc && (!proximoVencimiento || fechaVenc < proximoVencimiento)) {
            proximoVencimiento = fechaVenc;
          }
        }
      });

      let estadoSemaforo = 'AL_DIA';
      if (tieneMora) {
        estadoSemaforo = 'MORA';
      } else if (cuotasPendientesCount > 0) {
        estadoSemaforo = 'PENDIENTE';
      }

      return {
        idContrato,
        contratoOriginal: con,
        estadoContrato,
        fechaFinContrato: con.fecha_fin ? String(con.fecha_fin).split('T')[0] : null,
        inquilino: nombreInquilino,
        telefonoInquilino,
        idEdificio,
        edificio: nombreEdificio,
        direccion_edificio: direccionEdificio,
        codigoUnidad,
        deptoNumero,
        deptoPiso,
        deptoBloque,
        personas: con.personas || con.cantidad_personas || con.cantidadPersonas || 1,
        montoAlquiler: Number(con.monto_renta || con.monto_alquiler || con.precio_alquiler || 0),
        moneda: con.moneda || 'BOB',
        totalDeuda,
        totalPagado,
        cuotasPendientesCount,
        estadoSemaforo,
        proximoVencimiento,
      };
    });
  }, [contratos, cobros, departamentosMap, edificiosMap, usuariosMap]);

  const contratoActivo = useMemo(() => {
    if (!contratoActivoId) return null;
    return tarjetasContratos.find(c => Number(c.idContrato) === Number(contratoActivoId)) || null;
  }, [contratoActivoId, tarjetasContratos]);

  // Agrupacion por periodo: calcula correlativo anual y prioriza meses por cobrar arriba y pagados abajo
  const gruposMensualesContrato = useMemo(() => {
    if (!contratoActivoId) return [];
    const cobrosDelContrato = cobros.filter(c => Number(c.id_contrato) === Number(contratoActivoId));
    const grupos = {};

    cobrosDelContrato.forEach(cobro => {
      const mes = Number(cobro.periodo_mes) || 1;
      const anio = Number(cobro.periodo_anio) || 2026;
      const clave = `${anio}-${String(mes).padStart(2, '0')}`;

      if (!grupos[clave]) {
        grupos[clave] = {
          clave,
          mes,
          anio,
          nombrePeriodo: `${MESES[mes] || 'Mes'} ${anio}`,
          fechaPago: cobro.fecha_pago || cobro.updated_date || cobro.fecha_vencimiento,
          fechaInicio: cobro.fecha_inicio,
          fechaFin: cobro.fecha_fin,
          idRecibo: cobro.id_cobro || cobro.id,
          numeroRecibo: cobro.numero_recibo || null,
          items: [],
          totalMonto: 0,
          totalSaldo: 0,
        };
      }

      if (!grupos[clave].numeroRecibo && cobro.numero_recibo) {
        grupos[clave].numeroRecibo = cobro.numero_recibo;
      }

      const monto = Number(cobro.monto || 0);
      const esPagado = (cobro.estado || '').toUpperCase() === 'PAGADO';
      const saldo = esPagado ? 0 : Math.max(0, Number(cobro.saldo_pendiente ?? monto));

      grupos[clave].items.push({
        ...cobro,
        saldoCalculado: saldo,
        esPagado
      });

      grupos[clave].totalMonto += monto;
      grupos[clave].totalSaldo += saldo;
    });

    // 1. Orden cronologico ascendente primero para asignar el correlativo anual exacto (0001, 0002...)
    const listaCronologica = Object.values(grupos)
      .map(g => ({
        ...g,
        estaCompletamentePagado: g.items.length > 0 && 
          g.items.every(it => it.esPagado) && 
          g.totalSaldo === 0,
      }))
      .sort((a, b) => a.clave.localeCompare(b.clave));

    const contadorPorAnio = {};
    const conCorrelativo = listaCronologica.map(g => {
      contadorPorAnio[g.anio] = (contadorPorAnio[g.anio] || 0) + 1;
      return {
        ...g,
        correlativoAnual: contadorPorAnio[g.anio],
      };
    });

    // 2. Orden visual para el modal:
    //    - Primero los pendientes por cobrar (el mas proximo/reciente por cobrar arriba)
    //    - Abajo los ya pagados (el ultimo pagado arriba de la seccion pagados)
    return conCorrelativo.sort((a, b) => {
      if (a.estaCompletamentePagado !== b.estaCompletamentePagado) {
        return a.estaCompletamentePagado ? 1 : -1;
      }
      if (!a.estaCompletamentePagado) {
        return a.clave.localeCompare(b.clave);
      }
      return b.clave.localeCompare(a.clave);
    });
  }, [contratoActivoId, cobros]);

  // Abrir modal de WhatsApp
  const abrirModalWhatsapp = (grupo) => {
    if (!contratoActivo) return;

    const lineasConceptos = grupo.items.map(it => {
      const nombre = conceptosMap[it.id_concepto] || it.descripcion || 'Concepto';
      const monto = Number(it.monto || 0).toFixed(2);
      const nota = it.motivo_ajuste ? ` (${it.motivo_ajuste})` : '';
      return `• ${nombre}: ${monto} ${it.moneda || contratoActivo.moneda}${nota}`;
    }).join('\n');

    const estadoTexto = grupo.estaCompletamentePagado 
      ? 'RECIBO DE PAGO CANCELADO' 
      : 'DETALLE DE COBRO DEL PERIODO';

    const mensajeArmado = 
      `*${estadoTexto}*\n` +
      `Inquilino: ${contratoActivo.inquilino}\n` +
      `Inmueble: [${contratoActivo.codigoUnidad}] ${contratoActivo.edificio} - Piso ${contratoActivo.deptoPiso} Depto ${contratoActivo.deptoNumero}\n` +
      `Periodo: *${grupo.nombrePeriodo}*\n` +
      `Fecha emision: ${formatFechaDMY(fechaReciboManual)}\n\n` +
      `*Detalle:*\n${lineasConceptos}\n\n` +
      `*Total del periodo:* ${grupo.totalMonto.toFixed(2)} ${contratoActivo.moneda}` +
      (!grupo.estaCompletamentePagado ? `\n*Saldo pendiente:* ${grupo.totalSaldo.toFixed(2)} ${contratoActivo.moneda}` : '');

    setModalWhatsappData({
      grupo,
      telefono: contratoActivo.telefonoInquilino || '',
      mensaje: mensajeArmado
    });
  };

  // Enviar solo texto a WhatsApp Web / App
  const handleEnviarWhatsapp = (e) => {
    e.preventDefault();
    if (!modalWhatsappData) return;

    const soloDigitos = String(modalWhatsappData.telefono || '').replace(/\D/g, '');
    if (!soloDigitos || soloDigitos.length < 7) {
      toast.error('Ingresa un numero de celular valido');
      return;
    }

    const numeroConCodigo = soloDigitos.length === 8 ? `591${soloDigitos}` : soloDigitos;
    const url = `https://wa.me/${numeroConCodigo}?text=${encodeURIComponent(modalWhatsappData.mensaje)}`;
    
    window.open(url, '_blank', 'noopener,noreferrer');
    setModalWhatsappData(null);
  };

  // Subir captura PNG del recibo a Cloudinary y abrir WhatsApp con el enlace directo
  const handleEnviarImagenCloudinaryWhatsapp = async () => {
    if (!modalWhatsappData || !contratoActivo) return;

    const soloDigitos = String(modalWhatsappData.telefono || '').replace(/\D/g, '');
    if (!soloDigitos || soloDigitos.length < 7) {
      toast.error('Ingresa un numero de celular valido');
      return;
    }

    setSubiendoImagenWhatsapp(true);
    const toastId = toast.loading('Generando captura del recibo y subiendo a la nube...');

    try {
      const { blob, nombreArchivo } = await generarReciboImagen({
        contrato: contratoActivo,
        grupo: modalWhatsappData.grupo,
        fechaEmision: fechaReciboManual,
        conceptosMap,
      });

      const respuesta = await subirReciboImagenCloudinary(blob, nombreArchivo);
      const urlImagen = respuesta?.url;

      if (!urlImagen) {
        throw new Error('El servidor no devolvio el enlace de la imagen');
      }

      const mensajeConEnlace = `${modalWhatsappData.mensaje}\n\n*Ver Recibo Oficial (Imagen):*\n${urlImagen}`;
      const numeroConCodigo = soloDigitos.length === 8 ? `591${soloDigitos}` : soloDigitos;
      const urlWhatsapp = `https://wa.me/${numeroConCodigo}?text=${encodeURIComponent(mensajeConEnlace)}`;

      toast.success('Recibo listo. Abriendo WhatsApp...', { id: toastId });
      window.open(urlWhatsapp, '_blank', 'noopener,noreferrer');
      setModalWhatsappData(null);
    } catch (error) {
      console.error('Error al generar y subir imagen del recibo:', error);
      toast.error(error.message || 'No se pudo subir la imagen del recibo', { id: toastId });
    } finally {
      setSubiendoImagenWhatsapp(false);
    }
  };

  // Desbloquear edicion de precios de un mes
  const activarEdicionMes = (grupo) => {
    const inicial = {};
    grupo.items.forEach(it => {
      if (!it.esPagado) {
        const id = it.id_cobro || it.id;
        inicial[id] = String(Number(it.monto || 0));
      }
    });
    setMontosEditadosMap(inicial);
    setMotivoEdicionMes('');
    setMesEditandoClave(grupo.clave);
  };

  const cancelarEdicionMes = () => {
    setMesEditandoClave(null);
    setMontosEditadosMap({});
    setMotivoEdicionMes('');
  };

  // Guardar nuevos montos modificados del mes
  const handleGuardarEdicionMes = async (grupo) => {
    const itemsParaActualizar = [];

    for (const it of grupo.items) {
      if (it.esPagado) continue;
      const id = it.id_cobro || it.id;
      const nuevoValor = Number(montosEditadosMap[id]);

      if (isNaN(nuevoValor) || nuevoValor < 0) {
        toast.error('Todos los montos editados deben ser numeros validos');
        return;
      }

      if (nuevoValor !== Number(it.monto)) {
        itemsParaActualizar.push({
          id_cobro: Number(id),
          monto: nuevoValor,
          motivo_ajuste: motivoEdicionMes.trim() || 'Ajuste por visitas / consumo adicional'
        });
      }
    }

    if (itemsParaActualizar.length === 0) {
      cancelarEdicionMes();
      return;
    }

    setGuardandoEdicionMes(true);
    const toastId = toast.loading('Actualizando precios del mes...');

    try {
      await actualizarCobrosLote(itemsParaActualizar);

      const mapaActualizados = new Map(
        itemsParaActualizar.map(item => [Number(item.id_cobro), item])
      );

      setCobros(prev => prev.map(c => {
        const id = Number(c.id_cobro || c.id);
        const mod = mapaActualizados.get(id);
        if (!mod) return c;
        return {
          ...c,
          monto: mod.monto,
          saldo_pendiente: mod.monto,
          monto_original: c.monto_original || c.monto,
          motivo_ajuste: mod.motivo_ajuste
        };
      }));

      toast.success('Tarifas del mes actualizadas correctamente', { id: toastId });
      cancelarEdicionMes();
    } catch (error) {
      console.error('Error actualizando montos del mes:', error);
      toast.error(error.message || 'No se pudieron guardar los nuevos montos', { id: toastId });
    } finally {
      setGuardandoEdicionMes(false);
    }
  };

  // Procesar finalizacion anticipada del contrato
  const handleConfirmarFinalizacion = async (e) => {
    e.preventDefault();
    if (!contratoActivo || !fechaFinalizacion) {
      toast.error('Selecciona la fecha de conclusion del contrato');
      return;
    }

    setFinalizandoContrato(true);
    const toastId = toast.loading('Finalizando contrato y ajustando cartera de cobros...');

    try {
      await finalizarContrato(contratoActivo.idContrato, fechaFinalizacion);
      toast.success('Contrato finalizado y cuotas futuras depuradas', { id: toastId });
      setModalFinalizarAbierto(false);
      await cargarDatos();
    } catch (error) {
      console.error('Error al finalizar contrato:', error);
      toast.error(error.message || 'No se pudo finalizar el contrato', { id: toastId });
    } finally {
      setFinalizandoContrato(false);
    }
  };

  // Inicializacion del modal de pago individual
  const abrirFormPago = (cobro) => {
    const esPagado = (cobro.estado || '').toUpperCase() === 'PAGADO';
    const saldo = esPagado ? 0 : Number(cobro.saldo_pendiente ?? cobro.monto ?? 0);
    const cantPersonasContrato = contratoActivo?.personas || 1;

    setCobroAPagar(cobro);
    setFormPago({
      monto: saldo,
      metodo_pago: 'EFECTIVO',
      comprobante: '',
      aplicarAjuste: false,
      tipoAjuste: 'MANUAL',
      diasPresentes: 15,
      personasAjustadas: cantPersonasContrato,
      montoAjustadoManual: saldo.toString(),
      motivoAjuste: ''
    });
  };

  // Recalculo dinamico de montos basado en la excepcion
  const recalcularMontoAjuste = (tipo, valor) => {
    if (!cobroAPagar) return;
    const montoBase = Number(cobroAPagar.monto || 0);
    const cantPersonasBase = contratoActivo?.personas || 1;

    let nuevoCalculado = montoBase;

    if (tipo === 'DIAS') {
      const dias = Math.max(1, Math.min(30, Number(valor)));
      nuevoCalculado = Number(((montoBase / 30) * dias).toFixed(2));
    } else if (tipo === 'PERSONAS') {
      const personas = Math.max(1, Number(valor));
      const valorPorPersona = montoBase / cantPersonasBase;
      nuevoCalculado = Number((valorPorPersona * personas).toFixed(2));
    }

    setFormPago(prev => ({
      ...prev,
      monto: nuevoCalculado,
      montoAjustadoManual: nuevoCalculado.toString()
    }));
  };

  // Envio del pago y persistencia del ajuste
  const handleConfirmarPago = async (e) => {
    e.preventDefault();
    if (!cobroAPagar) return;

    const idTarget = cobroAPagar.id_cobro || cobroAPagar.id;
    const montoPagado = Number(formPago.monto);

    if (isNaN(montoPagado) || montoPagado <= 0) {
      toast.error('El monto debe ser un numero mayor a 0');
      return;
    }

    if (formPago.aplicarAjuste && !formPago.motivoAjuste.trim()) {
      toast.error('Especifica el motivo del ajuste o excepcion');
      return;
    }

    setSubmittingPago(true);
    const toastId = toast.loading('Procesando cobro y actualizando saldo...');

    try {
      const payload = {
        monto: montoPagado,
        metodo_pago: formPago.metodo_pago,
        comprobante: formPago.comprobante ? formPago.comprobante.trim() : null,
        ...(formPago.aplicarAjuste ? {
          nuevo_monto: montoPagado,
          motivo_ajuste: formPago.motivoAjuste.trim()
        } : {})
      };

      const respuesta = await pagarCobro(idTarget, payload);
      const cobroActualizadoServidor = respuesta?.cobro;

      setCobros(prevCobros => prevCobros.map(c => {
        if (Number(c.id_cobro || c.id) !== Number(idTarget)) return c;

        if (cobroActualizadoServidor) {
          return {
            ...c,
            ...cobroActualizadoServidor
          };
        }

        const montoBase = formPago.aplicarAjuste ? montoPagado : Number(c.monto);
        const saldoAnterior = c.saldo_pendiente !== undefined && c.saldo_pendiente !== null 
          ? Number(c.saldo_pendiente) 
          : montoBase;
        const saldoCalculado = formPago.aplicarAjuste ? 0 : Math.max(0, saldoAnterior - montoPagado);

        return {
          ...c,
          monto: montoBase,
          saldo_pendiente: saldoCalculado,
          estado: saldoCalculado === 0 ? 'PAGADO' : 'PENDIENTE',
          ...(formPago.aplicarAjuste ? {
            motivo_ajuste: formPago.motivoAjuste.trim(),
            monto_original: c.monto_original || c.monto
          } : {})
        };
      }));

      toast.success('Cobro registrado exitosamente', { id: toastId });
      setCobroAPagar(null);
    } catch (error) {
      console.error('Error registrando pago:', error);
      toast.error(error.message || 'Error al procesar el cobro', { id: toastId });
    } finally {
      setSubmittingPago(false);
    }
  };

  const tarjetasFiltradas = useMemo(() => {
    return tarjetasContratos.filter(card => {
      const term = busqueda.toLowerCase().trim();
      const coincideTexto = !term || 
        card.codigoUnidad.toLowerCase().includes(term) ||
        card.inquilino.toLowerCase().includes(term) ||
        card.edificio.toLowerCase().includes(term) ||
        card.deptoNumero.toLowerCase().includes(term);

      const coincideEdificio = !filtroEdificio || String(card.idEdificio) === String(filtroEdificio);

      let coincideTab = true;
      if (tabEstado === 'MORA') {
        coincideTab = card.estadoSemaforo === 'MORA';
      } else if (tabEstado === 'AL_DIA') {
        coincideTab = card.estadoSemaforo === 'AL_DIA';
      }

      return coincideTexto && coincideEdificio && coincideTab;
    });
  }, [tarjetasContratos, busqueda, filtroEdificio, tabEstado]);

  const stats = useMemo(() => {
    const total = tarjetasContratos.length;
    const enMora = tarjetasContratos.filter(c => c.estadoSemaforo === 'MORA').length;
    const alDia = tarjetasContratos.filter(c => c.estadoSemaforo === 'AL_DIA').length;
    const pendientes = tarjetasContratos.filter(c => c.estadoSemaforo === 'PENDIENTE').length;
    return { total, enMora, alDia, pendientes };
  }, [tarjetasContratos]);

  return (
    <div className="bg-white rounded-2xl shadow-sm border border-slate-100 p-6 md:p-8 animate-fade-in relative">
      
      {/* Cabecera */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 mb-8">
        <div>
          <h2 className="text-xl font-extrabold text-slate-800">Cartera de Cobros y Expensas</h2>
          <p className="text-sm text-slate-500">Supervisa inquilinos, cobra cuotas, finaliza contratos y emite comprobantes oficiales.</p>
        </div>
      </div>

      {/* Metricas de resumen */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-8">
        <div className="p-4 bg-slate-50 border border-slate-200/80 rounded-2xl">
          <span className="text-xs font-bold text-slate-400 uppercase tracking-wider block">Total Contratos</span>
          <p className="text-2xl font-black text-slate-800 mt-1">{stats.total}</p>
        </div>

        <div className="p-4 bg-emerald-50/60 border border-emerald-200 rounded-2xl">
          <span className="text-xs font-bold text-emerald-700 uppercase tracking-wider block">Al Dia</span>
          <p className="text-2xl font-black text-emerald-700 mt-1">{stats.alDia}</p>
        </div>

        <div className="p-4 bg-amber-50/60 border border-amber-200 rounded-2xl">
          <span className="text-xs font-bold text-amber-700 uppercase tracking-wider block">En Plazo</span>
          <p className="text-2xl font-black text-amber-700 mt-1">{stats.pendientes}</p>
        </div>

        <div className="p-4 bg-red-50/60 border border-red-200 rounded-2xl">
          <span className="text-xs font-bold text-red-700 uppercase tracking-wider block">En Mora / Deuda</span>
          <p className="text-2xl font-black text-red-700 mt-1">{stats.enMora}</p>
        </div>
      </div>

      {/* Barra de Filtros */}
      <div className="flex flex-col md:flex-row gap-4 justify-between items-stretch md:items-center mb-6">
        <div className="flex flex-col sm:flex-row gap-3 flex-1 max-w-2xl">
          <div className="flex-1 flex items-center bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5 focus-within:border-blue-600 focus-within:bg-white transition-all">
            <Search size={18} className="text-slate-400 shrink-0" />
            <input 
              type="text" 
              placeholder="Buscar por codigo (ej. L21SB), inquilino, edificio o depto..." 
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              className="bg-transparent border-none outline-none ml-2 text-sm text-slate-800 w-full placeholder:text-slate-400"
            />
            {busqueda && (
              <button onClick={() => setBusqueda('')} className="text-slate-400 hover:text-slate-600 cursor-pointer">
                <X size={16} />
              </button>
            )}
          </div>

          <div className="relative flex items-center min-w-[200px]">
            <Building2 size={18} className="absolute left-4 text-slate-400 pointer-events-none" />
            <select
              value={filtroEdificio}
              onChange={(e) => setFiltroEdificio(e.target.value)}
              className="w-full py-2.5 pl-11 pr-8 bg-slate-50 border border-slate-200 rounded-xl text-sm font-semibold text-slate-700 outline-none focus:border-blue-600 focus:bg-white appearance-none cursor-pointer"
            >
              <option value="">Todos los Edificios</option>
              {edificios.map(ed => (
                <option key={ed.id_edificio || ed.id} value={ed.id_edificio || ed.id}>
                  {ed.nombre}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex bg-slate-100 p-1 rounded-xl shrink-0 self-start md:self-auto">
          <button
            type="button"
            onClick={() => setTabEstado('TODOS')}
            className={`px-4 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
              tabEstado === 'TODOS' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-900'
            }`}
          >
            Todos ({stats.total})
          </button>
          <button
            type="button"
            onClick={() => setTabEstado('MORA')}
            className={`px-4 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
              tabEstado === 'MORA' ? 'bg-red-600 text-white shadow-sm' : 'text-slate-500 hover:text-red-600'
            }`}
          >
            Con Mora ({stats.enMora})
          </button>
          <button
            type="button"
            onClick={() => setTabEstado('AL_DIA')}
            className={`px-4 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
              tabEstado === 'AL_DIA' ? 'bg-emerald-600 text-white shadow-sm' : 'text-slate-500 hover:text-emerald-600'
            }`}
          >
            Al Dia ({stats.alDia})
          </button>
        </div>
      </div>

      {/* Cuadricula de tarjetas */}
      {loading ? (
        <div className="flex flex-col items-center justify-center py-20 text-slate-400 gap-3">
          <Loader2 size={32} className="animate-spin text-blue-600" />
          <span className="text-sm font-semibold">Cargando contratos y cuotas...</span>
        </div>
      ) : tarjetasFiltradas.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {tarjetasFiltradas.map(card => {
            const esMora = card.estadoSemaforo === 'MORA';
            const esAlDia = card.estadoSemaforo === 'AL_DIA';
            const esFinalizado = card.estadoContrato === 'FINALIZADO';

            return (
              <div
                key={card.idContrato}
                onClick={() => {
                  setContratoActivoId(card.idContrato);
                  setFechaReciboManual(getHoyLocalISO());
                  cancelarEdicionMes();
                }}
                className={`border rounded-2xl p-5 cursor-pointer transition-all duration-200 hover:shadow-lg hover:-translate-y-0.5 bg-white relative flex flex-col justify-between ${
                  esMora 
                    ? 'border-red-200 hover:border-red-400' 
                    : esAlDia 
                    ? 'border-slate-200 hover:border-emerald-300' 
                    : 'border-amber-200 hover:border-amber-400'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2 mb-3">
                    <div className="flex items-center gap-1.5">
                      <span className={`px-2.5 py-1 text-xs font-extrabold rounded-lg border flex items-center gap-1.5 ${
                        esMora 
                          ? 'bg-red-50 text-red-700 border-red-200' 
                          : esAlDia 
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200' 
                          : 'bg-amber-50 text-amber-700 border-amber-200'
                      }`}>
                        <span className={`w-2 h-2 rounded-full ${
                          esMora ? 'bg-red-600 animate-pulse' : esAlDia ? 'bg-emerald-500' : 'bg-amber-500'
                        }`} />
                        {esMora ? 'En Mora' : esAlDia ? 'Al Dia' : 'Pendiente'}
                      </span>

                      {esFinalizado && (
                        <span className="px-2 py-1 text-[10px] font-extrabold rounded-lg bg-slate-800 text-white uppercase">
                          Finalizado
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5">
                      <span className="px-2 py-1 bg-slate-900 text-white font-mono text-[11px] font-extrabold rounded-lg tracking-wider">
                        {card.codigoUnidad}
                      </span>
                      <span className="text-xs font-extrabold text-blue-600 bg-blue-50 px-2.5 py-1 rounded-lg border border-blue-100 flex items-center gap-1">
                        <Home size={13} /> Depto {card.deptoNumero}
                      </span>
                    </div>
                  </div>

                  <h3 className="font-black text-slate-900 text-base leading-snug flex items-center gap-1.5 truncate">
                    <User size={16} className="text-slate-400 shrink-0" />
                    <span className="truncate">{card.inquilino}</span>
                  </h3>

                  <p className="text-xs text-slate-500 font-medium mt-1 flex items-center gap-1">
                    <Building2 size={13} className="text-slate-400 shrink-0" />
                    <span className="truncate">{card.edificio}</span>
                    <span className="text-slate-300">•</span>
                    <span>Piso {card.deptoPiso}</span>
                    {card.deptoBloque && (
                      <>
                        <span className="text-slate-300">•</span>
                        <span className="text-slate-400 font-semibold">Bloque {card.deptoBloque}</span>
                      </>
                    )}
                  </p>
                </div>

                <div className="mt-5 pt-4 border-t border-slate-100">
                  <div className="flex items-end justify-between">
                    <div>
                      <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">
                        {esMora ? 'Saldo Deudor' : 'Renta Mensual'}
                      </span>
                      <p className={`text-lg font-black mt-0.5 ${esMora ? 'text-red-600' : 'text-slate-800'}`}>
                        {esMora ? card.totalDeuda.toFixed(2) : card.montoAlquiler.toFixed(2)} 
                        <span className="text-xs font-bold ml-1 text-slate-400">{card.moneda}</span>
                      </p>
                    </div>

                    <div className="text-right">
                      {card.proximoVencimiento ? (
                        <div className="text-xs text-slate-500 font-medium">
                          <span className="text-[10px] text-slate-400 uppercase font-bold block">Limite Proximo</span>
                          <span className={`font-bold flex items-center gap-1 justify-end ${esMora ? 'text-red-600' : 'text-slate-700'}`}>
                            <Calendar size={12} /> {formatFechaDMY(card.proximoVencimiento)}
                          </span>
                        </div>
                      ) : (
                        <span className="text-xs text-emerald-600 font-bold flex items-center gap-1">
                          <CheckCircle2 size={14} /> Sin deuda
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="mt-3 flex items-center justify-between text-xs font-bold text-blue-600 pt-2 border-t border-slate-50 group">
                    <span>Gestionar cobros</span>
                    <ArrowUpRight size={15} className="group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-transform" />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="text-center py-16 bg-slate-50 rounded-2xl border border-slate-200 text-slate-400">
          No se encontraron contratos con los filtros seleccionados.
        </div>
      )}

      {/* ================= MODAL DETALLE DE COBROS ================= */}
      {contratoActivo && (
        <div className="fixed inset-0 bg-slate-950/70 backdrop-blur-sm z-50 flex items-center justify-center p-4 animate-fade-in">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-100 w-full max-w-4xl overflow-hidden max-h-[90vh] flex flex-col animate-scale-up">
            
            {/* Cabecera modal */}
            <div className="bg-slate-900 px-6 py-4 text-white flex flex-wrap items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-3">
                <div className="p-2.5 bg-blue-600 rounded-xl">
                  <Wallet size={20} />
                </div>
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="px-2 py-0.5 bg-blue-600/30 text-blue-200 border border-blue-400/30 font-mono text-xs font-extrabold rounded-md tracking-wider">
                      {contratoActivo.codigoUnidad}
                    </span>
                    <h3 className="font-extrabold text-base">
                      Cobranzas - {contratoActivo.inquilino}
                    </h3>
                    {contratoActivo.estadoContrato === 'FINALIZADO' && (
                      <span className="px-2 py-0.5 text-[10px] font-black bg-red-500/20 text-red-200 border border-red-400/40 rounded-md uppercase">
                        Finalizado ({formatFechaDMY(contratoActivo.fechaFinContrato)})
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-400 mt-0.5">
                    {contratoActivo.edificio} • Piso {contratoActivo.deptoPiso} Depto {contratoActivo.deptoNumero} {contratoActivo.deptoBloque ? `(Bloque ${contratoActivo.deptoBloque})` : ''}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                {contratoActivo.estadoContrato !== 'FINALIZADO' && (
                  <button
                    type="button"
                    onClick={() => {
                      setFechaFinalizacion(getHoyLocalISO());
                      setModalFinalizarAbierto(true);
                    }}
                    className="px-3.5 py-1.5 bg-red-600 hover:bg-red-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-sm transition-colors cursor-pointer"
                  >
                    <FileX2 size={15} /> Finalizar Contrato
                  </button>
                )}

                <button 
                  type="button"
                  onClick={() => {
                    setContratoActivoId(null);
                    cancelarEdicionMes();
                  }} 
                  className="text-slate-400 hover:text-white p-1.5 rounded-lg transition-colors cursor-pointer"
                >
                  <X size={20} />
                </button>
              </div>
            </div>

            {/* Resumen superior con selector manual de Fecha del Recibo al lado del Saldo */}
            <div className="bg-slate-50 border-b border-slate-200 px-6 py-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 shrink-0">
              <div className="p-3 bg-white border border-slate-200 rounded-xl">
                <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">Total Pagado</span>
                <p className="text-lg font-black text-emerald-600 mt-0.5">
                  {contratoActivo.totalPagado.toFixed(2)} <span className="text-xs font-bold text-slate-400">{contratoActivo.moneda}</span>
                </p>
              </div>

              <div className="p-3 bg-white border border-slate-200 rounded-xl">
                <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">Saldo Pendiente</span>
                <p className={`text-lg font-black mt-0.5 ${contratoActivo.totalDeuda > 0 ? 'text-red-600' : 'text-slate-800'}`}>
                  {contratoActivo.totalDeuda.toFixed(2)} <span className="text-xs font-bold text-slate-400">{contratoActivo.moneda}</span>
                </p>
              </div>

              {/* Selector manual de fecha para impresion de recibo */}
              <div className="p-3 bg-blue-50/70 border border-blue-200 rounded-xl">
                <label className="text-[11px] font-extrabold text-blue-800 uppercase tracking-wider flex items-center gap-1 mb-1">
                  <Calendar size={12} /> Fecha del Recibo
                </label>
                <input
                  type="date"
                  value={fechaReciboManual}
                  onChange={(e) => setFechaReciboManual(e.target.value)}
                  className="w-full py-1 px-2 bg-white border border-blue-300 rounded-lg text-xs font-extrabold text-slate-800 outline-none focus:border-blue-600 cursor-pointer"
                />
              </div>

              <div className="p-3 bg-white border border-slate-200 rounded-xl">
                <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">Renta Pactada</span>
                <p className="text-lg font-black text-slate-900 mt-0.5">
                  {contratoActivo.montoAlquiler.toFixed(2)} <span className="text-xs font-bold text-slate-400">{contratoActivo.moneda} / mes</span>
                </p>
              </div>
            </div>

            {/* Listado de cuotas por periodo */}
            <div className="p-6 overflow-y-auto flex-1 space-y-6">
              {gruposMensualesContrato.length > 0 ? (
                gruposMensualesContrato.map((grupo) => {
                  const estaEditandoEsteMes = mesEditandoClave === grupo.clave;
                  const tieneItemsPendientes = grupo.items.some(it => !it.esPagado);

                  return (
                    <div key={grupo.clave} className="border border-slate-200 rounded-2xl overflow-hidden bg-white shadow-sm">
                      
                      <div className="bg-slate-50 px-5 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-2.5">
                          <Calendar size={18} className="text-blue-600" />
                          <span className="font-extrabold text-slate-800 text-sm">{grupo.nombrePeriodo}</span>
                          {grupo.estaCompletamentePagado ? (
                            <span className="bg-emerald-100 text-emerald-800 text-[11px] font-extrabold px-2.5 py-0.5 rounded-full border border-emerald-300 flex items-center gap-1">
                              <CheckCircle2 size={12} /> Periodo Cancelado
                            </span>
                          ) : (
                            <span className="bg-amber-100 text-amber-800 text-[11px] font-extrabold px-2.5 py-0.5 rounded-full border border-amber-300 flex items-center gap-1">
                              <Clock size={12} /> Saldo: {grupo.totalSaldo.toFixed(2)} {contratoActivo.moneda}
                            </span>
                          )}
                        </div>

                        {/* Botones de accion del periodo: Desbloquear Edicion, WhatsApp e Imprimir Recibo */}
                        <div className="flex flex-wrap items-center gap-2">
                          
                          {/* 1. Boton Desbloquear / Modificar precios del mes */}
                          {tieneItemsPendientes && (
                            !estaEditandoEsteMes ? (
                              <button
                                type="button"
                                onClick={() => activarEdicionMes(grupo)}
                                className="flex items-center gap-1.5 px-3 py-1.5 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-300 rounded-xl text-xs font-bold transition-colors cursor-pointer"
                                title="Desbloquear precios de este mes para recargos por visitas o consumo extra"
                              >
                                <Unlock size={13} /> Modificar Cobros
                              </button>
                            ) : (
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => handleGuardarEdicionMes(grupo)}
                                  disabled={guardandoEdicionMes}
                                  className="flex items-center gap-1 px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold shadow-sm transition-colors cursor-pointer disabled:opacity-50"
                                >
                                  {guardandoEdicionMes ? <Loader2 size={13} className="animate-spin" /> : <Save size={13} />}
                                  Guardar Precios
                                </button>
                                <button
                                  type="button"
                                  onClick={cancelarEdicionMes}
                                  disabled={guardandoEdicionMes}
                                  className="px-2.5 py-1.5 bg-slate-200 hover:bg-slate-300 text-slate-700 rounded-xl text-xs font-bold cursor-pointer"
                                >
                                  Cancelar
                                </button>
                              </div>
                            )
                          )}

                          {/* 2. Boton Enviar por WhatsApp */}
                          <button
                            type="button"
                            onClick={() => abrirModalWhatsapp(grupo)}
                            className="flex items-center gap-1.5 px-3 py-1.5 bg-[#25D366]/15 hover:bg-[#25D366]/25 text-emerald-800 border border-[#25D366]/40 rounded-xl text-xs font-bold transition-colors cursor-pointer"
                            title="Enviar detalle o recibo por WhatsApp"
                          >
                            <MessageCircle size={14} className="text-[#128C7E]" /> WhatsApp
                          </button>

                          {/* 3. Boton Imprimir Recibo */}
                          {grupo.estaCompletamentePagado ? (
                            <button
                              type="button"
                              onClick={() => setReciboData({
                                contrato: contratoActivo,
                                grupo,
                                fechaEmision: fechaReciboManual,
                              })}
                              className="flex items-center gap-1.5 px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold shadow-md shadow-emerald-600/20 transition-all active:scale-95 cursor-pointer"
                            >
                              <Printer size={14} /> Imprimir Recibo
                            </button>
                          ) : (
                            <div 
                              className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-100 border border-slate-200 text-slate-400 rounded-xl text-xs font-bold cursor-not-allowed select-none"
                              title="Todos los conceptos de este periodo deben estar cancelados para emitir recibo"
                            >
                              <Lock size={13} className="text-slate-400" /> Recibo Bloqueado
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Barra de motivo cuando el mes esta desbloqueado para edicion */}
                      {estaEditandoEsteMes && (
                        <div className="bg-amber-50/80 border-b border-amber-200 px-5 py-2.5 flex flex-col sm:flex-row sm:items-center gap-2">
                          <span className="text-xs font-extrabold text-amber-900 flex items-center gap-1.5 shrink-0">
                            <Edit3 size={14} /> Motivo del cambio:
                          </span>
                          <input
                            type="text"
                            placeholder="Ej. Visitas familiares (2 personas extra en agua y luz)..."
                            value={motivoEdicionMes}
                            onChange={(e) => setMotivoEdicionMes(e.target.value)}
                            className="flex-1 py-1.5 px-3 bg-white border border-amber-300 rounded-lg text-xs font-semibold text-slate-800 outline-none focus:border-blue-600"
                          />
                        </div>
                      )}

                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="border-b border-slate-100 text-[11px] font-bold text-slate-400 uppercase tracking-wider bg-white">
                            <th className="py-2.5 px-4">Concepto</th>
                            <th className="py-2.5 px-4">Monto</th>
                            <th className="py-2.5 px-4">Limite</th>
                            <th className="py-2.5 px-4">Estado</th>
                            <th className="py-2.5 px-4 text-right">Accion</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 text-sm">
                          {grupo.items.map((cobro) => {
                            const id = cobro.id_cobro || cobro.id;
                            const esPagado = cobro.esPagado;
                            const monto = Number(cobro.monto || 0);
                            const saldo = cobro.saldoCalculado;
                            const conceptoNombre = conceptosMap[cobro.id_concepto] || cobro.descripcion || 'Alquiler';
                            const tieneAjuste = Boolean(cobro.motivo_ajuste || cobro.monto_original);
                            const fechaLimiteReal = getFechaVencimientoRealISO(cobro, contratoActivo?.contratoOriginal?.fecha_inicio);

                            return (
                              <tr key={id} className="hover:bg-slate-50/50 transition-colors">
                                <td className="py-3 px-4">
                                  <span className="font-bold text-slate-800 text-xs flex items-center gap-1.5">
                                    {conceptoNombre}
                                    {tieneAjuste && (
                                      <span className="px-1.5 py-0.5 rounded text-[10px] font-extrabold bg-blue-100 text-blue-800 border border-blue-200">
                                        Ajustado
                                      </span>
                                    )}
                                  </span>
                                  {cobro.motivo_ajuste ? (
                                    <span className="text-[11px] font-medium text-blue-600 block italic">
                                      Nota: {cobro.motivo_ajuste}
                                    </span>
                                  ) : cobro.descripcion && cobro.descripcion !== conceptoNombre ? (
                                    <span className="text-[11px] text-slate-400 block">{cobro.descripcion}</span>
                                  ) : null}
                                </td>

                                <td className="py-3 px-4">
                                  {estaEditandoEsteMes && !esPagado ? (
                                    <div className="flex items-center gap-1.5">
                                      <input
                                        type="number"
                                        step="0.01"
                                        min="0"
                                        value={montosEditadosMap[id] ?? ''}
                                        onChange={(e) =>
                                          setMontosEditadosMap((prev) => ({
                                            ...prev,
                                            [id]: e.target.value,
                                          }))
                                        }
                                        className="w-24 py-1 px-2 border-2 border-amber-400 rounded-lg text-xs font-black text-slate-900 bg-amber-50/40 outline-none focus:border-blue-600"
                                      />
                                      <span className="text-xs font-bold text-slate-500">{cobro.moneda || 'BOB'}</span>
                                    </div>
                                  ) : (
                                    <>
                                      <span className="font-extrabold text-slate-900 text-xs">
                                        {monto.toFixed(2)} {cobro.moneda || 'BOB'}
                                      </span>
                                      {cobro.monto_original && Number(cobro.monto_original) !== monto && (
                                        <span className="text-[10px] text-slate-400 line-through block">
                                          Orig: {Number(cobro.monto_original).toFixed(2)}
                                        </span>
                                      )}
                                      {!esPagado && saldo < monto && saldo > 0 && (
                                        <span className="text-[11px] font-bold text-amber-600 block">Saldo: {saldo.toFixed(2)}</span>
                                      )}
                                    </>
                                  )}
                                </td>

                                <td className="py-3 px-4 text-xs font-medium text-slate-600">
                                  {formatFechaDMY(fechaLimiteReal)}
                                </td>

                                <td className="py-3 px-4">
                                  <span className={`px-2 py-0.5 text-[11px] font-extrabold border rounded-md ${
                                    esPagado 
                                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200' 
                                      : 'bg-amber-50 text-amber-700 border-amber-200'
                                  }`}>
                                    {esPagado ? 'PAGADO' : 'PENDIENTE'}
                                  </span>
                                </td>

                                <td className="py-3 px-4 text-right">
                                  {!esPagado ? (
                                    <button
                                      type="button"
                                      disabled={estaEditandoEsteMes}
                                      onClick={() => abrirFormPago(cobro)}
                                      className="px-3 py-1 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white font-bold text-xs rounded-lg shadow-sm transition-all active:scale-95 inline-flex items-center gap-1 cursor-pointer"
                                    >
                                      <CheckCircle2 size={13} /> Cobrar
                                    </button>
                                  ) : (
                                    <span className="text-xs font-bold text-emerald-600 inline-flex items-center gap-1">
                                      <CheckCircle2 size={14} /> Pagado
                                    </span>
                                  )}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  );
                })
              ) : (
                <div className="text-center py-10 text-slate-400 text-sm">
                  Este contrato no registra cuotas emitidas.
                </div>
              )}
            </div>

            {/* Pie modal */}
            <div className="px-6 py-3.5 bg-slate-50 border-t border-slate-200 flex justify-end">
              <button
                type="button"
                onClick={() => {
                  setContratoActivoId(null);
                  cancelarEdicionMes();
                }}
                className="px-5 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold transition-colors cursor-pointer"
              >
                Cerrar
              </button>
            </div>

          </div>
        </div>
      )}

      {/* ================= SUBMODAL ENVIAR RECIBO POR WHATSAPP ================= */}
      {modalWhatsappData && contratoActivo && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-[60] flex items-center justify-center p-4 animate-fade-in">
          <div className="bg-white rounded-3xl w-full max-w-md overflow-hidden shadow-2xl border border-slate-100 animate-scale-up">
            <div className="bg-[#128C7E] px-6 py-4 text-white flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <MessageCircle size={20} />
                <div>
                  <h3 className="font-extrabold text-base">Enviar por WhatsApp</h3>
                  <p className="text-xs text-emerald-100">{modalWhatsappData.grupo.nombrePeriodo}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setModalWhatsappData(null)}
                className="text-emerald-100 hover:text-white p-1 rounded-lg cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleEnviarWhatsapp} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase mb-1.5">
                  Numero de WhatsApp del Cliente *
                </label>
                <div className="relative flex items-center">
                  <Phone size={16} className="absolute left-3.5 text-slate-400 pointer-events-none" />
                  <input
                    type="text"
                    required
                    placeholder="Ej. 70012345 o 59170012345"
                    value={modalWhatsappData.telefono}
                    onChange={(e) =>
                      setModalWhatsappData((prev) => ({ ...prev, telefono: e.target.value }))
                    }
                    className="w-full py-2.5 pl-10 pr-3.5 border-2 border-slate-200 rounded-xl text-sm font-extrabold text-slate-900 outline-none focus:border-[#25D366]"
                  />
                </div>
                <span className="text-[11px] text-slate-400 mt-1 block">
                  Puedes modificar el numero aqui si el cliente cambio de linea.
                </span>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase mb-1.5">
                  Vista previa del mensaje
                </label>
                <textarea
                  rows={7}
                  value={modalWhatsappData.mensaje}
                  onChange={(e) =>
                    setModalWhatsappData((prev) => ({ ...prev, mensaje: e.target.value }))
                  }
                  className="w-full p-3 border border-slate-200 rounded-xl text-xs font-medium text-slate-700 bg-slate-50 outline-none focus:border-[#25D366] resize-none"
                />
              </div>

              <div className="flex flex-wrap justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  disabled={subiendoImagenWhatsapp}
                  onClick={() => setModalWhatsappData(null)}
                  className="px-3.5 py-2.5 rounded-xl font-bold text-slate-600 hover:bg-slate-100 text-xs cursor-pointer disabled:opacity-50"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={subiendoImagenWhatsapp}
                  className="px-4 py-2.5 bg-slate-800 hover:bg-slate-900 text-white font-bold rounded-xl text-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <MessageCircle size={14} /> Solo Texto
                </button>
                <button
                  type="button"
                  disabled={subiendoImagenWhatsapp}
                  onClick={handleEnviarImagenCloudinaryWhatsapp}
                  className="px-4 py-2.5 bg-[#25D366] hover:bg-[#1ebe5d] text-white font-bold rounded-xl shadow-lg shadow-emerald-600/20 text-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {subiendoImagenWhatsapp ? (
                    <>
                      <Loader2 size={14} className="animate-spin" /> Subiendo Imagen...
                    </>
                  ) : (
                    <>
                      <Printer size={14} /> Enviar Imagen Recibo
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ================= SUBMODAL FINALIZAR CONTRATO ================= */}
      {modalFinalizarAbierto && contratoActivo && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-[60] flex items-center justify-center p-4 animate-fade-in">
          <div className="bg-white rounded-3xl w-full max-w-md overflow-hidden shadow-2xl border border-slate-100 animate-scale-up">
            <div className="bg-red-600 px-6 py-4 text-white flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <AlertTriangle size={20} />
                <h3 className="font-extrabold text-base">Finalizar Contrato</h3>
              </div>
              <button
                type="button"
                onClick={() => setModalFinalizarAbierto(false)}
                className="text-red-100 hover:text-white p-1 rounded-lg cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleConfirmarFinalizacion} className="p-6 space-y-4">
              <p className="text-xs text-slate-600 leading-relaxed">
                Estas a punto de concluir el contrato de <strong className="text-slate-900">{contratoActivo.inquilino}</strong> ({contratoActivo.codigoUnidad} - Depto {contratoActivo.deptoNumero}).
              </p>

              <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-900 space-y-1">
                <p className="font-bold">Al confirmar esta accion:</p>
                <ul className="list-disc pl-4 space-y-0.5">
                  <li>Se contabilizaran cuotas unicamente hasta el mes de la fecha indicada.</li>
                  <li>Las cuotas pendientes de meses posteriores seran eliminadas.</li>
                  <li>El departamento pasara a estado <strong>DISPONIBLE</strong>.</li>
                </ul>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase mb-1.5">
                  Fecha de Conclusion del Contrato *
                </label>
                <input
                  type="date"
                  required
                  value={fechaFinalizacion}
                  onChange={(e) => setFechaFinalizacion(e.target.value)}
                  className="w-full py-2.5 px-3.5 border-2 border-slate-200 rounded-xl text-sm font-extrabold text-slate-900 outline-none focus:border-red-600"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setModalFinalizarAbierto(false)}
                  className="px-4 py-2.5 rounded-xl font-bold text-slate-600 hover:bg-slate-100 text-xs cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={finalizandoContrato}
                  className="px-5 py-2.5 bg-red-600 hover:bg-red-700 text-white font-bold rounded-xl shadow-lg shadow-red-600/20 text-xs disabled:opacity-50 flex items-center gap-1.5 cursor-pointer"
                >
                  {finalizandoContrato ? (
                    <>
                      <Loader2 size={15} className="animate-spin" /> Procesando...
                    </>
                  ) : (
                    'Confirmar Finalizacion'
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ================= SUBMODAL PAGO INDIVIDUAL CON AJUSTES ================= */}
      {cobroAPagar && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-[60] flex items-center justify-center p-4 animate-fade-in">
          <div className="bg-white rounded-3xl w-full max-w-lg overflow-hidden shadow-2xl border border-slate-100 animate-scale-up">
            
            <div className="bg-slate-900 px-6 py-4 text-white flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <CreditCard size={20} className="text-emerald-400" />
                <div>
                  <h3 className="font-extrabold text-sm sm:text-base">
                    Cobrar Cuota: {conceptosMap[cobroAPagar.id_concepto] || cobroAPagar.descripcion || 'Servicio'}
                  </h3>
                  <p className="text-xs text-slate-400">
                    Contrato: {contratoActivo?.inquilino} • {contratoActivo?.codigoUnidad} (Depto {contratoActivo?.deptoNumero})
                  </p>
                </div>
              </div>
              <button 
                type="button"
                onClick={() => setCobroAPagar(null)} 
                className="text-slate-400 hover:text-white p-1 rounded-lg cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleConfirmarPago} className="p-6 space-y-4 max-h-[85vh] overflow-y-auto">
              
              {/* Seccion de excepciones y rebajas */}
              <div className="bg-blue-50/70 border border-blue-200 rounded-2xl p-3.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Sliders size={16} className="text-blue-600" />
                    <span className="text-xs font-extrabold text-blue-900">
                      ¿Aplicar rebaja o excepcion en este cobro?
                    </span>
                  </div>
                  <label className="relative inline-flex items-center cursor-pointer">
                    <input 
                      type="checkbox" 
                      className="sr-only peer"
                      checked={formPago.aplicarAjuste}
                      onChange={(e) => {
                        const activo = e.target.checked;
                        const montoOriginal = cobroAPagar.saldo_pendiente ?? cobroAPagar.monto;
                        setFormPago({
                          ...formPago,
                          aplicarAjuste: activo,
                          monto: montoOriginal,
                          montoAjustadoManual: montoOriginal.toString(),
                          motivoAjuste: activo ? formPago.motivoAjuste : ''
                        });
                      }}
                    />
                    <div className="w-10 h-5 bg-slate-300 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-blue-600"></div>
                  </label>
                </div>

                {/* Opciones del calculo de ajuste */}
                {formPago.aplicarAjuste && (
                  <div className="mt-3 pt-3 border-t border-blue-200/80 space-y-3">
                    
                    <div className="grid grid-cols-3 gap-1.5 p-1 bg-white rounded-xl border border-blue-200 text-xs font-bold">
                      <button
                        type="button"
                        onClick={() => {
                          setFormPago(prev => ({ ...prev, tipoAjuste: 'DIAS' }));
                          recalcularMontoAjuste('DIAS', formPago.diasPresentes);
                        }}
                        className={`py-1.5 rounded-lg transition-all cursor-pointer ${
                          formPago.tipoAjuste === 'DIAS' ? 'bg-blue-600 text-white shadow-sm' : 'text-slate-600 hover:text-blue-600'
                        }`}
                      >
                        Por Dias (Viaje)
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setFormPago(prev => ({ ...prev, tipoAjuste: 'PERSONAS' }));
                          recalcularMontoAjuste('PERSONAS', formPago.personasAjustadas);
                        }}
                        className={`py-1.5 rounded-lg transition-all cursor-pointer ${
                          formPago.tipoAjuste === 'PERSONAS' ? 'bg-blue-600 text-white shadow-sm' : 'text-slate-600 hover:text-blue-600'
                        }`}
                      >
                        Por Personas
                      </button>
                      <button
                        type="button"
                        onClick={() => setFormPago(prev => ({ ...prev, tipoAjuste: 'MANUAL' }))}
                        className={`py-1.5 rounded-lg transition-all cursor-pointer ${
                          formPago.tipoAjuste === 'MANUAL' ? 'bg-blue-600 text-white shadow-sm' : 'text-slate-600 hover:text-blue-600'
                        }`}
                      >
                        Monto Directo
                      </button>
                    </div>

                    {/* Modo 1: Dias de estadia */}
                    {formPago.tipoAjuste === 'DIAS' && (
                      <div className="bg-white p-3 rounded-xl border border-blue-100 space-y-1.5">
                        <div className="flex justify-between text-xs font-bold text-slate-700">
                          <span>Dias habitados este mes:</span>
                          <span className="text-blue-600 font-extrabold">{formPago.diasPresentes} de 30 dias</span>
                        </div>
                        <input 
                          type="range"
                          min="1"
                          max="30"
                          value={formPago.diasPresentes}
                          onChange={(e) => {
                            const d = Number(e.target.value);
                            setFormPago(prev => ({ ...prev, diasPresentes: d }));
                            recalcularMontoAjuste('DIAS', d);
                          }}
                          className="w-full accent-blue-600 cursor-pointer"
                        />
                        <span className="text-[11px] text-slate-400 block">
                          Prorratea el total del mes sobre una base estandar de 30 dias.
                        </span>
                      </div>
                    )}

                    {/* Modo 2: Numero de personas */}
                    {formPago.tipoAjuste === 'PERSONAS' && (
                      <div className="bg-white p-3 rounded-xl border border-blue-100 flex items-center justify-between">
                        <label className="text-xs font-bold text-slate-700">
                          Personas presentes en el mes:
                        </label>
                        <input 
                          type="number"
                          min="1"
                          max="15"
                          value={formPago.personasAjustadas}
                          onChange={(e) => {
                            const p = Number(e.target.value);
                            setFormPago(prev => ({ ...prev, personasAjustadas: p }));
                            recalcularMontoAjuste('PERSONAS', p);
                          }}
                          className="w-20 py-1.5 px-3 border border-slate-300 rounded-lg text-sm font-black text-center text-slate-800 outline-none focus:border-blue-600"
                        />
                      </div>
                    )}

                    {/* Modo 3: Monto manual directo */}
                    {formPago.tipoAjuste === 'MANUAL' && (
                      <div className="bg-white p-3 rounded-xl border border-blue-100 flex items-center justify-between">
                        <label className="text-xs font-bold text-slate-700">
                          Importe acordado ({cobroAPagar.moneda || 'BOB'}):
                        </label>
                        <input 
                          type="number"
                          step="0.01"
                          value={formPago.montoAjustadoManual}
                          onChange={(e) => {
                            const val = e.target.value;
                            setFormPago(prev => ({ 
                              ...prev, 
                              montoAjustadoManual: val, 
                              monto: val 
                            }));
                          }}
                          className="w-28 py-1.5 px-3 border border-slate-300 rounded-lg text-sm font-black text-right text-slate-800 outline-none focus:border-blue-600"
                        />
                      </div>
                    )}

                    {/* Justificacion de la excepcion */}
                    <div>
                      <label className="block text-xs font-extrabold text-blue-900 mb-1">
                        Motivo de la excepcion / observacion *
                      </label>
                      <input 
                        type="text"
                        required={formPago.aplicarAjuste}
                        placeholder="Ej. Viaje 15 dias, Visitas familiares, Descuento autorizado..."
                        value={formPago.motivoAjuste}
                        onChange={(e) => setFormPago({ ...formPago, motivoAjuste: e.target.value })}
                        className="w-full py-2 px-3 bg-white border border-blue-300 rounded-xl text-xs font-semibold text-slate-800 outline-none focus:border-blue-600"
                      />
                    </div>

                  </div>
                )}
              </div>

              {/* Monto final a cobrar */}
              <div>
                <label className="block text-xs font-bold text-slate-600 uppercase mb-1">
                  Monto Final a Cobrar ({cobroAPagar.moneda || 'BOB'}) *
                </label>
                <div className="relative">
                  <input 
                    type="number" 
                    step="0.01" 
                    required
                    value={formPago.monto} 
                    onChange={(e) => {
                      const val = e.target.value;
                      setFormPago(prev => ({
                        ...prev,
                        monto: val,
                        montoAjustadoManual: val
                      }));
                    }}
                    className="w-full py-3 px-4 border-2 border-slate-200 rounded-xl font-black text-2xl text-slate-900 outline-none focus:border-emerald-600 bg-slate-50"
                  />
                  {formPago.aplicarAjuste && (
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-extrabold text-blue-600 bg-blue-50 px-2 py-1 rounded-md border border-blue-200">
                      Modificado
                    </span>
                  )}
                </div>
              </div>

              {/* Metodo de pago */}
              <div>
                <label className="block text-xs font-bold text-slate-600 uppercase mb-1">
                  Metodo de Pago *
                </label>
                <select 
                  value={formPago.metodo_pago} 
                  onChange={(e) => setFormPago({ ...formPago, metodo_pago: e.target.value })}
                  className="w-full py-3 px-4 border-2 border-slate-200 rounded-xl font-bold text-slate-800 outline-none focus:border-emerald-600 bg-white cursor-pointer text-sm"
                >
                  <option value="EFECTIVO">Efectivo</option>
                  <option value="TRANSFERENCIA">Transferencia Bancaria / QR</option>
                  <option value="TARJETA">Tarjeta Debito / Credito</option>
                </select>
              </div>

              {/* Comprobante */}
              <div>
                <label className="block text-xs font-bold text-slate-600 uppercase mb-1">
                  Nº Comprobante / Transaccion (Opcional)
                </label>
                <input 
                  type="text" 
                  placeholder="Ej. TR-89104"
                  value={formPago.comprobante} 
                  onChange={(e) => setFormPago({ ...formPago, comprobante: e.target.value })}
                  className="w-full py-2.5 px-4 border-2 border-slate-200 rounded-xl font-medium text-slate-800 outline-none focus:border-emerald-600 bg-slate-50 text-sm"
                />
              </div>

              {/* Acciones */}
              <div className="flex justify-end gap-2 pt-4 border-t border-slate-100">
                <button 
                  type="button" 
                  onClick={() => setCobroAPagar(null)}
                  className="px-4 py-2.5 rounded-xl font-bold text-slate-600 hover:bg-slate-100 text-sm cursor-pointer"
                >
                  Cancelar
                </button>
                <button 
                  type="submit" 
                  disabled={submittingPago}
                  className="px-6 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl shadow-lg shadow-emerald-600/20 text-sm disabled:opacity-50 flex items-center gap-2 active:scale-95 cursor-pointer"
                >
                  {submittingPago ? (
                    <>
                      <Loader2 size={16} className="animate-spin" /> Procesando...
                    </>
                  ) : (
                    'Confirmar y Cobrar'
                  )}
                </button>
              </div>

            </form>
          </div>
        </div>
      )}

      {/* Modal Recibo Oficial */}
      {reciboData && (
        <Recibo
          reciboData={reciboData}
          conceptosMap={conceptosMap}
          onClose={() => setReciboData(null)}
        />
      )}

    </div>
  );
}