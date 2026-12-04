import { useState, useEffect, useMemo } from 'react';
import { UserPlus, Edit2, X, CheckCircle2, Globe, Loader2 } from 'lucide-react';
import toast from 'react-hot-toast';

const PARENTESCOS_ESTANDAR = [
  'Titular',
  'Hijo(a)',
  'Conyuge / Pareja',
  'Padre / Madre',
  'Hermano(a)',
  'Sobrino(a)',
  'Tio(a)',
  'Beneficiario / Ocupante Real',
  'Companero(a) de Cuarto',
];

const OPCIONES_OBSERVACIONES_HABITANTE = [
  { key: 'Moto', placeholder: 'Ej. MOTO #10, Placa 1234ABC...' },
  { key: 'Mascotas', placeholder: 'Ej. 1 perro pequeño, 1 gato...' },
  { key: 'Bicicleta', placeholder: 'Ej. Bicicleta montañera #2...' },
];

// Parsea el texto guardado en BD (ej. "Moto: MOTO #10, Mascotas") al estado de checkboxes
const parsearObservacionesTexto = (texto = '') => {
  const estado = {};
  if (!texto || !texto.trim()) return estado;

  const partes = texto.split(',').map((p) => p.trim()).filter(Boolean);
  const extras = [];

  partes.forEach((parte) => {
    const match = OPCIONES_OBSERVACIONES_HABITANTE.find(
      (op) =>
        parte.toLowerCase() === op.key.toLowerCase() ||
        parte.toLowerCase().startsWith(`${op.key.toLowerCase()}:`)
    );

    if (match) {
      const idxDosPuntos = parte.indexOf(':');
      const detalle = idxDosPuntos !== -1 ? parte.slice(idxDosPuntos + 1).trim() : '';
      estado[match.key] = { activo: true, detalle };
    } else {
      extras.push(parte);
    }
  });

  if (extras.length > 0) {
    estado._extra = extras.join(', ');
  }

  return estado;
};

export function ModalNuevoHabitante({
  isOpen,
  onClose,
  onAgregar,
  habitanteInicial = null,
  loading = false,
}) {
  const esEdicion = Boolean(habitanteInicial);

  const [nombres, setNombres] = useState('');
  const [primerApellido, setPrimerApellido] = useState('');
  const [segundoApellido, setSegundoApellido] = useState('');
  const [ciNit, setCiNit] = useState('');
  const [nacionalidad, setNacionalidad] = useState('Boliviana');
  const [parentescoSeleccion, setParentescoSeleccion] = useState('Hijo(a)');
  const [parentescoOtro, setParentescoOtro] = useState('');
  const [telefono, setTelefono] = useState('');
  const [esTitular, setEsTitular] = useState('NO');

  // Observaciones mediante checkboxes + detalle individual
  const [observaciones, setObservaciones] = useState({});

  useEffect(() => {
    if (!isOpen) return;

    if (habitanteInicial) {
      setNombres(habitanteInicial.nombres || '');
      setPrimerApellido(habitanteInicial.primer_apellido || '');
      setSegundoApellido(habitanteInicial.segundo_apellido || '');
      setCiNit(habitanteInicial.ci_nit || '');
      setNacionalidad(habitanteInicial.nacionalidad || 'Boliviana');
      setTelefono(habitanteInicial.telefono || '');
      setEsTitular(habitanteInicial.es_titular || 'NO');

      const par = habitanteInicial.parentesco || 'Hijo(a)';
      if (PARENTESCOS_ESTANDAR.includes(par)) {
        setParentescoSeleccion(par);
        setParentescoOtro('');
      } else {
        setParentescoSeleccion('OTRO');
        setParentescoOtro(par);
      }

      setObservaciones(parsearObservacionesTexto(habitanteInicial.observaciones || ''));
    } else {
      setNombres('');
      setPrimerApellido('');
      setSegundoApellido('');
      setCiNit('');
      setNacionalidad('Boliviana');
      setTelefono('');
      setParentescoSeleccion('Hijo(a)');
      setParentescoOtro('');
      setEsTitular('NO');
      setObservaciones({});
    }
  }, [isOpen, habitanteInicial]);

  const observacionesFormateadas = useMemo(() => {
    const partes = [];

    OPCIONES_OBSERVACIONES_HABITANTE.forEach(({ key }) => {
      const item = observaciones[key];
      if (item?.activo) {
        const detalle = (item.detalle || '').trim();
        partes.push(detalle ? `${key}: ${detalle}` : key);
      }
    });

    if (observaciones._extra) {
      partes.push(observaciones._extra);
    }

    return partes.join(', ');
  }, [observaciones]);

  if (!isOpen) return null;

  const handleToggleObservacion = (key) => {
    setObservaciones((prev) => {
      const yaActivo = Boolean(prev[key]?.activo);
      return {
        ...prev,
        [key]: {
          activo: !yaActivo,
          detalle: !yaActivo ? (prev[key]?.detalle || '') : '',
        },
      };
    });
  };

  const handleDetalleObservacion = (key, texto) => {
    setObservaciones((prev) => ({
      ...prev,
      [key]: {
        activo: true,
        detalle: texto,
      },
    }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!nombres.trim() || !primerApellido.trim()) {
      toast.error('Nombre y primer apellido son obligatorios');
      return;
    }

    if (parentescoSeleccion === 'OTRO' && !parentescoOtro.trim()) {
      toast.error('Especifica el parentesco o vinculo del habitante');
      return;
    }

    const parentescoFinal =
      parentescoSeleccion === 'OTRO'
        ? parentescoOtro.trim()
        : parentescoSeleccion;

    const payload = {
      id_temp: habitanteInicial?.id_temp || Date.now(),
      ...(habitanteInicial?.id_habitante
        ? { id_habitante: habitanteInicial.id_habitante }
        : {}),
      nombres: nombres.trim(),
      primer_apellido: primerApellido.trim(),
      segundo_apellido: segundoApellido.trim(),
      ci_nit: ciNit.trim(),
      nacionalidad: nacionalidad.trim() || 'Boliviana',
      parentesco: parentescoFinal,
      telefono: telefono.trim(),
      observaciones: observacionesFormateadas,
      es_titular: parentescoFinal === 'Titular' ? 'SI' : esTitular,
    };

    const resultado = await onAgregar(payload);
    if (resultado === false) return;

    if (!esEdicion) {
      toast.success('Habitante agregado al censo del contrato');
      setNombres('');
      setPrimerApellido('');
      setSegundoApellido('');
      setCiNit('');
      setNacionalidad('Boliviana');
      setTelefono('');
      setParentescoSeleccion('Hijo(a)');
      setParentescoOtro('');
      setEsTitular('NO');
      setObservaciones({});
    }

    onClose();
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-fade-in">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-100 w-full max-w-lg overflow-hidden relative animate-scale-up">
        
        {/* Cabecera del modal */}
        <div className="flex items-center justify-between p-6 border-b border-slate-100 bg-slate-50/50">
          <div className="flex items-center gap-3">
            <div className={`p-2.5 rounded-xl ${esEdicion ? 'bg-amber-50 text-amber-600' : 'bg-blue-50 text-blue-600'}`}>
              {esEdicion ? <Edit2 size={20} /> : <UserPlus size={20} />}
            </div>
            <div>
              <h3 className="font-extrabold text-slate-900 text-lg">
                {esEdicion ? 'Editar Datos del Habitante' : 'Registrar Habitante / Ocupante'}
              </h3>
              <p className="text-xs text-slate-500">
                Censo de personas autorizadas a residir en la unidad
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={loading}
            onClick={onClose}
            className="p-2 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        {/* Formulario */}
        <form onSubmit={handleSubmit} className="p-6 space-y-4 max-h-[82vh] overflow-y-auto">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                Nombre(s) *
              </label>
              <input
                type="text"
                required
                placeholder="Ej. Mateo"
                value={nombres}
                onChange={(e) => setNombres(e.target.value)}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm outline-none focus:border-blue-600 focus:bg-white transition-all font-semibold"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                Primer Apellido *
              </label>
              <input
                type="text"
                required
                placeholder="Ej. Mendoza"
                value={primerApellido}
                onChange={(e) => setPrimerApellido(e.target.value)}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm outline-none focus:border-blue-600 focus:bg-white transition-all font-semibold"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                Segundo Apellido
              </label>
              <input
                type="text"
                placeholder="Opcional"
                value={segundoApellido}
                onChange={(e) => setSegundoApellido(e.target.value)}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm outline-none focus:border-blue-600 focus:bg-white transition-all"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                CI / Documento
              </label>
              <input
                type="text"
                placeholder="Ej. 8541236"
                value={ciNit}
                onChange={(e) => setCiNit(e.target.value)}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm outline-none focus:border-blue-600 focus:bg-white transition-all"
              />
            </div>
          </div>

          {/* Nacionalidad y Telefono */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                Nacionalidad *
              </label>
              <div className="relative flex items-center">
                <Globe size={15} className="absolute left-3.5 text-slate-400 pointer-events-none" />
                <input
                  type="text"
                  required
                  placeholder="Ej. Boliviana"
                  value={nacionalidad}
                  onChange={(e) => setNacionalidad(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl pl-9 pr-3.5 py-2.5 text-sm outline-none focus:border-blue-600 focus:bg-white transition-all font-semibold"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                Telefono de Contacto
              </label>
              <input
                type="text"
                placeholder="Ej. 79865432"
                value={telefono}
                onChange={(e) => setTelefono(e.target.value)}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm outline-none focus:border-blue-600 focus:bg-white transition-all"
              />
            </div>
          </div>

          {/* Selector de Parentesco */}
          <div className="space-y-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                Parentesco o Vinculo *
              </label>
              <select
                value={parentescoSeleccion}
                onChange={(e) => setParentescoSeleccion(e.target.value)}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm font-bold text-slate-800 outline-none focus:border-blue-600 focus:bg-white transition-all appearance-none cursor-pointer"
              >
                <option value="Titular">Titular</option>
                <option value="Hijo(a)">Hijo(a)</option>
                <option value="Conyuge / Pareja">Conyuge / Pareja</option>
                <option value="Padre / Madre">Padre / Madre</option>
                <option value="Hermano(a)">Hermano(a)</option>
                <option value="Sobrino(a)">Sobrino(a)</option>
                <option value="Tio(a)">Tio(a)</option>
                <option value="Beneficiario / Ocupante Real">Beneficiario / Ocupante Real</option>
                <option value="Companero(a) de Cuarto">Companero(a) de Cuarto</option>
                <option value="OTRO">OTRO (Especificar manualmente)</option>
              </select>
            </div>

            {parentescoSeleccion === 'OTRO' && (
              <div className="p-3 bg-blue-50/70 border border-blue-200 rounded-xl animate-fade-in">
                <label className="block text-xs font-extrabold text-blue-900 mb-1">
                  Especificar Parentesco / Relacion *
                </label>
                <input
                  type="text"
                  required
                  placeholder="Ej. Primo(a), Empleado(a), Apoderado..."
                  value={parentescoOtro}
                  onChange={(e) => setParentescoOtro(e.target.value)}
                  className="w-full bg-white border border-blue-300 rounded-lg px-3 py-2 text-sm font-semibold text-slate-800 outline-none focus:border-blue-600"
                />
              </div>
            )}
          </div>

          {/* Observaciones mediante checkboxes + campo de detalle por opcion marcada */}
          <div className="pt-2 border-t border-slate-100">
            <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-2">
              Observaciones (Marca y anota el detalle)
            </label>
            <div className="space-y-2.5">
              {OPCIONES_OBSERVACIONES_HABITANTE.map(({ key, placeholder }) => {
                const obsItem = observaciones[key] || { activo: false, detalle: '' };
                const marcado = Boolean(obsItem.activo);

                return (
                  <div
                    key={key}
                    className={`p-3 rounded-xl border transition-all ${
                      marcado
                        ? 'bg-blue-50/80 border-blue-500 shadow-sm'
                        : 'bg-slate-50 border-slate-200 hover:bg-white'
                    }`}
                  >
                    <label className="flex items-center gap-2.5 text-xs font-bold cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={marcado}
                        onChange={() => handleToggleObservacion(key)}
                        className="w-4 h-4 accent-blue-600 rounded cursor-pointer"
                      />
                      <span className={marcado ? 'text-blue-900' : 'text-slate-700'}>{key}</span>
                    </label>

                    {marcado && (
                      <input
                        type="text"
                        placeholder={placeholder}
                        value={obsItem.detalle}
                        onChange={(e) => handleDetalleObservacion(key, e.target.value)}
                        className="mt-2 w-full py-2 px-3 bg-white border border-blue-300 rounded-lg text-xs font-semibold text-slate-800 outline-none focus:border-blue-600"
                      />
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-100">
            <button
              type="button"
              disabled={loading}
              onClick={onClose}
              className="px-4 py-2.5 text-sm font-bold text-slate-600 hover:bg-slate-100 rounded-xl transition-all cursor-pointer disabled:opacity-50"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={loading}
              className="flex items-center gap-2 bg-blue-600 hover:bg-blue-700 text-white font-bold px-5 py-2.5 rounded-xl text-sm transition-all shadow-lg shadow-blue-600/20 active:scale-95 cursor-pointer disabled:opacity-50"
            >
              {loading ? (
                <>
                  <Loader2 size={16} className="animate-spin" /> Guardando...
                </>
              ) : (
                <>
                  <CheckCircle2 size={16} />
                  {esEdicion ? 'Guardar Cambios' : 'Agregar Habitante'}
                </>
              )}
            </button>
          </div>
        </form>

      </div>
    </div>
  );
}