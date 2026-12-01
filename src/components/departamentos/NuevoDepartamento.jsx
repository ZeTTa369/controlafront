import { useState, useEffect, useMemo } from "react";
import {
  Home,
  Hash,
  Layers,
  BedDouble,
  Bath,
  Building2,
  Info,
  X,
  Tag,
  Compass,
  Droplets,
  Zap,
  UploadCloud,
  Trash2,
  Loader2,
  Key,
  QrCode,
} from "lucide-react";
import toast from "react-hot-toast";
import {
  crearDepartamento,
  actualizarDepartamento,
  subirFotosDepartamento,
  obtenerFotosDepartamento,
  eliminarFotoDepartamento,
} from "../../services/departamentoService";
import { listarEdificios } from "../../services/edificioService";
import { ModalConfirmarEliminar } from "../modals/ModalConfirmarEliminar";
import { generarCodigoDepartamento } from "../utils/codigoDepartamento";

export function NuevoDepartamento({
  onClose,
  onSave,
  departamentoAEditar = null,
}) {
  const [edificios, setEdificios] = useState([]);
  const [loadingEdificios, setLoadingEdificios] = useState(true);

  // Estado del formulario
  const [formData, setFormData] = useState({
    edificioId: "",
    piso: "",
    numero: "",
    bloque: "",
    medidor_agua: "COMPARTIDO",
    medidor_luz: "INDEPENDIENTE",
    tipoDepartamento: "DEPARTAMENTO",
    habitaciones: "1",
    banos: "1",
    numero_llaves: "1",
    precioMensual: "",
    observaciones: "",
  });

  // Estados de carga de imagenes
  const [archivosFotos, setArchivosFotos] = useState([]);
  const [previewsLocales, setPreviewsLocales] = useState([]);
  const [fotosGuardadas, setFotosGuardadas] = useState([]);
  const [cargandoFotos, setCargandoFotos] = useState(false);

  // Modal para confirmacion de eliminacion de foto
  const [fotoAEliminarId, setFotoAEliminarId] = useState(null);
  const [eliminandoFoto, setEliminandoFoto] = useState(false);

  const [isSubmitting, setIsSubmitting] = useState(false);

  // Calculo en tiempo real del codigo de la unidad (Ej. L21SB)
  const codigoGenerado = useMemo(() => {
    const edificioObj = edificios.find(
      (e) => String(e.id_edificio || e.id) === String(formData.edificioId),
    );
    return generarCodigoDepartamento({
      nombreEdificio: edificioObj?.nombre || "",
      piso: formData.piso,
      numeroDepartamento: formData.numero,
      bloque: formData.bloque,
    });
  }, [edificios, formData.edificioId, formData.piso, formData.numero, formData.bloque]);

  // Carga inicial de edificios
  useEffect(() => {
    cargarEdificios();
  }, []);

  // Limpieza de URLs creadas en memoria para evitar fugas de recursos
  useEffect(() => {
    return () => {
      previewsLocales.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [previewsLocales]);

  // Precarga de valores cuando se entra en modo edicion
  useEffect(() => {
    if (departamentoAEditar) {
      const idDepto =
        departamentoAEditar.id_departamento || departamentoAEditar.id;

      setFormData({
        edificioId:
          departamentoAEditar.id_edificio ||
          departamentoAEditar.edificioId ||
          "",
        piso: departamentoAEditar.piso ?? "",
        numero:
          departamentoAEditar.numero_departamento ||
          departamentoAEditar.numero ||
          "",
        bloque: departamentoAEditar.bloque || "",
        medidor_agua: departamentoAEditar.medidor_agua || "COMPARTIDO",
        medidor_luz: departamentoAEditar.medidor_luz || "INDEPENDIENTE",
        tipoDepartamento:
          departamentoAEditar.tipo_inmueble ||
          departamentoAEditar.estado ||
          "DEPARTAMENTO",
        habitaciones: String(departamentoAEditar.habitaciones ?? 1),
        banos: String(departamentoAEditar.banos ?? 1),
        numero_llaves: String(departamentoAEditar.numero_llaves ?? 1),
        precioMensual: String(
          departamentoAEditar.precio_alquiler ||
            departamentoAEditar.precioMensual ||
            "",
        ),
        observaciones: departamentoAEditar.observaciones || "",
      });

      if (idDepto) {
        cargarFotosExistentes(idDepto);
      }
    }
  }, [departamentoAEditar]);

  const cargarFotosExistentes = async (idDepto) => {
    setCargandoFotos(true);
    try {
      const data = await obtenerFotosDepartamento(idDepto);
      setFotosGuardadas(Array.isArray(data) ? data : []);
    } catch (err) {
      console.error("Error al cargar fotos existentes:", err);
    } finally {
      setCargandoFotos(false);
    }
  };

  const cargarEdificios = async () => {
    try {
      const data = await listarEdificios();
      setEdificios(data || []);

      if (Array.isArray(data) && data.length > 0 && !departamentoAEditar) {
        setFormData((prev) => ({
          ...prev,
          edificioId: data[0].id_edificio || data[0].id,
        }));
      }
    } catch (error) {
      console.error("Error al cargar la lista de edificios:", error);
      toast.error("No se pudieron cargar los edificios");
    } finally {
      setLoadingEdificios(false);
    }
  };

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({
      ...prev,
      [name]: value,
    }));
  };

  // Manejo de seleccion de archivos locales
  const handleFotosChange = (e) => {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;

    const nuevasPreviews = files.map((file) => URL.createObjectURL(file));

    setArchivosFotos((prev) => [...prev, ...files]);
    setPreviewsLocales((prev) => [...prev, ...nuevasPreviews]);
  };

  // Remover foto del buffer local antes de subirla
  const quitarFotoLocal = (index) => {
    URL.revokeObjectURL(previewsLocales[index]);
    setArchivosFotos((prev) => prev.filter((_, i) => i !== index));
    setPreviewsLocales((prev) => prev.filter((_, i) => i !== index));
  };

  // Confirmar eliminacion de foto almacenada
  const confirmarEliminarFoto = async () => {
    if (!fotoAEliminarId) return;

    setEliminandoFoto(true);
    const toastId = toast.loading("Eliminando fotografia...");
    try {
      await eliminarFotoDepartamento(fotoAEliminarId);
      setFotosGuardadas((prev) =>
        prev.filter((f) => f.id_departamento_foto !== fotoAEliminarId),
      );
      toast.success("Fotografia eliminada correctamente", { id: toastId });
      setFotoAEliminarId(null);
    } catch (err) {
      toast.error(err.message || "Error al eliminar fotografia", {
        id: toastId,
      });
    } finally {
      setEliminandoFoto(false);
    }
  };

  // Envio de datos principales y subida de archivos
  const handleSubmit = async (e) => {
    e.preventDefault();
    setIsSubmitting(true);

    const isEdit = Boolean(departamentoAEditar);
    const id = departamentoAEditar?.id_departamento || departamentoAEditar?.id;
    const toastId = toast.loading(
      isEdit ? "Actualizando unidad..." : "Guardando unidad...",
    );

    // Mapeo del payload incluyendo el codigo generado y el numero de llaves
    const payload = {
      id_edificio: Number(formData.edificioId),
      codigo: codigoGenerado,
      piso: String(formData.piso || "").trim().toUpperCase() || "1",
      numero_departamento: String(formData.numero).trim(),
      bloque: formData.bloque ? formData.bloque : null,
      medidor_agua: formData.medidor_agua,
      medidor_luz: formData.medidor_luz,
      tipo_inmueble: formData.tipoDepartamento,
      habitaciones: Number(formData.habitaciones),
      banos: Number(formData.banos),
      numero_llaves: Number(formData.numero_llaves) || 1,
      precio_alquiler: Number(formData.precioMensual),
      observaciones: formData.observaciones?.trim() || null,
    };

    try {
      let deptoGuardado;

      // Persistencia mediante la capa de servicio centralizada
      if (isEdit) {
        deptoGuardado = await actualizarDepartamento(id, payload);
      } else {
        deptoGuardado = await crearDepartamento(payload);
      }

      const idDeptoDestino =
        id || deptoGuardado.id_departamento || deptoGuardado.id;

      // Carga multipart de fotografias si el usuario selecciono archivos
      if (archivosFotos.length > 0 && idDeptoDestino) {
        toast.loading("Subiendo fotografias a la nube...", { id: toastId });
        const formDataFotos = new FormData();
        archivosFotos.forEach((file) => {
          formDataFotos.append("fotos", file);
        });

        await subirFotosDepartamento(idDeptoDestino, formDataFotos);
      }

      toast.success(
        isEdit
          ? `Departamento (${codigoGenerado}) actualizado correctamente`
          : `Departamento (${codigoGenerado}) registrado exitosamente`,
        { id: toastId },
      );

      if (onSave) onSave(deptoGuardado);
      if (onClose) onClose();
    } catch (error) {
      toast.error(error.message || "Error al procesar el departamento", {
        id: toastId,
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="bg-white rounded-2xl shadow-xl border border-slate-100 overflow-hidden max-w-2xl mx-auto relative animate-fade-in">
      {/* Cabecera del modal */}
      <div className="bg-slate-900 px-8 py-6 text-white flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="p-2.5 bg-blue-600 rounded-xl text-white">
            <Home size={24} />
          </div>
          <div>
            <h2 className="text-xl font-extrabold">
              {departamentoAEditar
                ? "Editar Unidad / Departamento"
                : "Registrar Nueva Unidad / Departamento"}
            </h2>
            <p className="text-sm text-slate-400">
              Ubicacion, bloque, fotos, llaves y medidores de servicio
            </p>
          </div>
        </div>

        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-white p-2 rounded-lg transition-colors cursor-pointer"
          >
            <X size={20} />
          </button>
        )}
      </div>

      {/* Formulario principal */}
      <form onSubmit={handleSubmit} className="p-8 space-y-6">
        {/* Seleccion de Edificio */}
        <div>
          <label className="block text-sm font-bold text-slate-700 mb-2">
            Edificio / Condominio *
          </label>
          <div className="relative flex items-center group">
            <Building2
              size={18}
              className="absolute left-4 text-slate-400 group-focus-within:text-blue-600 transition-colors pointer-events-none"
            />
            <select
              name="edificioId"
              required
              value={formData.edificioId}
              onChange={handleChange}
              disabled={loadingEdificios}
              className="w-full py-3.5 pl-11 pr-4 border-2 border-slate-200 rounded-xl text-slate-900 bg-slate-50 outline-none transition-all focus:border-blue-600 focus:bg-white font-medium appearance-none cursor-pointer"
            >
              <option value="" disabled>
                {loadingEdificios
                  ? "Cargando edificios..."
                  : "Selecciona el edificio al que pertenece..."}
              </option>
              {edificios.map((e) => (
                <option
                  key={e.id_edificio || e.id}
                  value={e.id_edificio || e.id}
                >
                  {e.nombre} - {e.direccion}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Piso, Numero y Bloque */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-sm font-bold text-slate-700 mb-2">
              Piso / Nivel *
            </label>
            <div className="relative flex items-center group">
              <Layers
                size={18}
                className="absolute left-4 text-slate-400 group-focus-within:text-blue-600 transition-colors pointer-events-none"
              />
              <input
                type="text"
                name="piso"
                required
                maxLength={20}
                placeholder="Ej. 1, 2, PB, MZ..."
                value={formData.piso}
                onChange={handleChange}
                className="w-full py-3.5 pl-11 pr-4 border-2 border-slate-200 rounded-xl text-slate-900 bg-slate-50 outline-none transition-all focus:border-blue-600 focus:bg-white font-bold uppercase"
              />
            </div>
          </div>

          <div>
            <label className="block text-sm font-bold text-slate-700 mb-2">
              Unidad / Depto *
            </label>
            <div className="relative flex items-center group">
              <Hash
                size={18}
                className="absolute left-4 text-slate-400 group-focus-within:text-blue-600 transition-colors pointer-events-none"
              />
              <input
                type="text"
                name="numero"
                required
                placeholder="Ej. 1, 101..."
                value={formData.numero}
                onChange={handleChange}
                className="w-full py-3.5 pl-11 pr-4 border-2 border-slate-200 rounded-xl text-slate-900 bg-slate-50 outline-none transition-all focus:border-blue-600 focus:bg-white font-bold"
              />
            </div>
          </div>

          <div>
            <label className="block text-sm font-bold text-slate-700 mb-2">
              Bloque{" "}
              <span className="text-xs font-normal text-slate-400">
                (Opcional)
              </span>
            </label>
            <div className="relative flex items-center group">
              <Compass
                size={18}
                className="absolute left-4 text-slate-400 group-focus-within:text-blue-600 transition-colors pointer-events-none"
              />
              <select
                name="bloque"
                value={formData.bloque}
                onChange={handleChange}
                className="w-full py-3.5 pl-11 pr-4 border-2 border-slate-200 rounded-xl text-slate-900 bg-slate-50 outline-none transition-all focus:border-blue-600 focus:bg-white font-bold appearance-none cursor-pointer text-sm"
              >
                <option value="">Sin bloque (SB)</option>
                <option value="Exterior">Exterior</option>
                <option value="Interior">Interior</option>
              </select>
            </div>
          </div>
        </div>

        {/* Vista previa en tiempo real del Codigo de la Unidad */}
        <div className="flex items-center justify-between px-4 py-3 bg-blue-50/70 border border-blue-200 rounded-xl">
          <div className="flex items-center gap-2 text-xs font-bold text-blue-900">
            <QrCode size={16} className="text-blue-600 shrink-0" />
            <span>Código Identificador de Unidad:</span>
          </div>
          <span className="px-3 py-1 bg-blue-600 text-white font-mono font-extrabold text-sm tracking-wider rounded-lg shadow-sm">
            {codigoGenerado}
          </span>
        </div>

        {/* Configuracion de Medidores */}
        <div className="p-5 bg-slate-50 border border-slate-200 rounded-2xl">
          <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-3">
            Configuracion de Servicios y Medidores
          </label>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5 flex items-center gap-1.5">
                <Droplets size={15} className="text-blue-500" /> Medidor de Agua
              </label>
              <select
                name="medidor_agua"
                value={formData.medidor_agua}
                onChange={handleChange}
                className="w-full py-2.5 px-3 border-2 border-slate-200 rounded-xl text-sm font-semibold bg-white outline-none focus:border-blue-600 cursor-pointer"
              >
                <option value="COMPARTIDO">Medidor Compartido (Por defecto)</option>
                <option value="INDEPENDIENTE">Medidor Independiente</option>
                <option value="NO_TIENE">No tiene medidor</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5 flex items-center gap-1.5">
                <Zap size={15} className="text-amber-500" /> Medidor de Luz
              </label>
              <select
                name="medidor_luz"
                value={formData.medidor_luz}
                onChange={handleChange}
                className="w-full py-2.5 px-3 border-2 border-slate-200 rounded-xl text-sm font-semibold bg-white outline-none focus:border-blue-600 cursor-pointer"
              >
                <option value="INDEPENDIENTE">Medidor Independiente</option>
                <option value="COMPARTIDO">Medidor Compartido</option>
              </select>
            </div>
          </div>
        </div>

        {/* Tipo de Inmueble y Precio Sugerido */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div>
            <label className="block text-sm font-bold text-slate-700 mb-2">
              Tipo de Inmueble
            </label>
            <div className="relative flex items-center group">
              <Tag
                size={18}
                className="absolute left-4 text-slate-400 group-focus-within:text-blue-600 transition-colors pointer-events-none"
              />
              <select
                name="tipoDepartamento"
                value={formData.tipoDepartamento}
                onChange={handleChange}
                className="w-full py-3.5 pl-11 pr-4 border-2 border-slate-200 rounded-xl text-slate-900 bg-slate-50 outline-none transition-all focus:border-blue-600 focus:bg-white font-semibold appearance-none cursor-pointer"
              >
                <option value="CUARTO">Cuarto</option>
                <option value="MONOAMBIENTE">Monoambiente</option>
                <option value="GARZONIER">Garzonier</option>
                <option value="DEPARTAMENTO">Departamento</option>
                <option value="GALERIA_TIENDA">Galeria - Tienda</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-sm font-bold text-slate-700 mb-2">
              Precio Sugerido (Bs / Mes) *
            </label>
            <div className="relative flex items-center group">
              <span className="absolute left-4 text-xs font-black text-slate-400 group-focus-within:text-blue-600 transition-colors select-none">
                Bs.
              </span>
              <input
                type="number"
                step="0.01"
                name="precioMensual"
                required
                placeholder="Ej. 1500"
                value={formData.precioMensual}
                onChange={handleChange}
                className="w-full py-3.5 pl-12 pr-4 border-2 border-slate-200 rounded-xl text-slate-900 bg-slate-50 outline-none transition-all focus:border-blue-600 focus:bg-white font-extrabold text-blue-600"
              />
            </div>
          </div>
        </div>

        {/* Distribucion interna: Habitaciones, Baños y Llaves */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-sm font-bold text-slate-700 mb-2">
              Habitaciones
            </label>
            <div className="relative flex items-center group">
              <BedDouble
                size={18}
                className="absolute left-4 text-slate-400 group-focus-within:text-blue-600 transition-colors"
              />
              <input
                type="number"
                name="habitaciones"
                min="0"
                required
                value={formData.habitaciones}
                onChange={handleChange}
                className="w-full py-3.5 pl-11 pr-4 border-2 border-slate-200 rounded-xl text-slate-900 bg-slate-50 outline-none transition-all focus:border-blue-600 focus:bg-white font-medium"
              />
            </div>
          </div>

          <div>
            <label className="block text-sm font-bold text-slate-700 mb-2">
              Banos
            </label>
            <div className="relative flex items-center group">
              <Bath
                size={18}
                className="absolute left-4 text-slate-400 group-focus-within:text-blue-600 transition-colors"
              />
              <input
                type="number"
                name="banos"
                min="0"
                step="0.5"
                required
                value={formData.banos}
                onChange={handleChange}
                className="w-full py-3.5 pl-11 pr-4 border-2 border-slate-200 rounded-xl text-slate-900 bg-slate-50 outline-none transition-all focus:border-blue-600 focus:bg-white font-medium"
              />
            </div>
          </div>

          <div>
            <label className="block text-sm font-bold text-slate-700 mb-2">
              Nº de Llaves *
            </label>
            <div className="relative flex items-center group">
              <Key
                size={18}
                className="absolute left-4 text-slate-400 group-focus-within:text-blue-600 transition-colors"
              />
              <input
                type="number"
                name="numero_llaves"
                min="0"
                required
                placeholder="Ej. 2"
                value={formData.numero_llaves}
                onChange={handleChange}
                className="w-full py-3.5 pl-11 pr-4 border-2 border-slate-200 rounded-xl text-slate-900 bg-slate-50 outline-none transition-all focus:border-blue-600 focus:bg-white font-bold"
              />
            </div>
          </div>
        </div>

        {/* Modulo de Fotografias */}
        <div className="p-5 bg-slate-50 border border-slate-200 rounded-2xl space-y-4">
          <div className="flex items-center justify-between">
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-500">
              Fotografias del Departamento
            </label>
            <span className="text-xs text-slate-400">
              Almacenamiento Cloudinary (JPG, PNG, WEBP)
            </span>
          </div>

          {/* Area para soltar o seleccionar archivos */}
          <label className="border-2 border-dashed border-slate-300 hover:border-blue-500 bg-white hover:bg-blue-50/40 transition-all rounded-xl p-5 flex flex-col items-center justify-center cursor-pointer">
            <UploadCloud size={30} className="text-slate-400 mb-1.5" />
            <span className="text-xs font-bold text-slate-700">
              Haz clic para seleccionar fotos
            </span>
            <span className="text-[11px] text-slate-400 mt-0.5">
              Puedes seleccionar varias imagenes a la vez
            </span>
            <input
              type="file"
              multiple
              accept="image/png, image/jpeg, image/webp"
              onChange={handleFotosChange}
              className="hidden"
            />
          </label>

          {/* Previsualizacion de nuevas fotografias seleccionadas */}
          {previewsLocales.length > 0 && (
            <div>
              <span className="text-[11px] font-bold text-blue-600 uppercase tracking-wider block mb-2">
                Nuevas fotos por subir ({previewsLocales.length})
              </span>
              <div className="grid grid-cols-3 sm:grid-cols-4 gap-3">
                {previewsLocales.map((url, idx) => (
                  <div
                    key={idx}
                    className="relative aspect-video sm:aspect-square rounded-xl overflow-hidden border border-slate-200 group shadow-sm"
                  >
                    <img
                      src={url}
                      alt="Nueva foto"
                      className="w-full h-full object-cover"
                    />
                    <button
                      type="button"
                      onClick={() => quitarFotoLocal(idx)}
                      className="absolute top-1.5 right-1.5 bg-slate-900/80 hover:bg-red-600 text-white p-1 rounded-full transition-colors cursor-pointer"
                      title="Quitar seleccion"
                    >
                      <X size={13} />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Galeria de fotos guardadas previamente (Modo Edicion) */}
          {cargandoFotos ? (
            <div className="flex items-center gap-2 text-xs text-slate-400 py-2">
              <Loader2 size={14} className="animate-spin text-blue-600" />
              Cargando fotografias del servidor...
            </div>
          ) : fotosGuardadas.length > 0 ? (
            <div className="pt-3 border-t border-slate-200">
              <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block mb-2">
                Fotos Guardadas en el Sistema ({fotosGuardadas.length})
              </span>
              <div className="grid grid-cols-3 sm:grid-cols-4 gap-3">
                {fotosGuardadas.map((f) => (
                  <div
                    key={f.id_departamento_foto}
                    className="relative aspect-video sm:aspect-square rounded-xl overflow-hidden border border-slate-200 group shadow-sm"
                  >
                    <img
                      src={f.url}
                      alt="Foto departamento"
                      className="w-full h-full object-cover"
                    />
                    <button
                      type="button"
                      onClick={() => setFotoAEliminarId(f.id_departamento_foto)}
                      className="absolute top-1.5 right-1.5 bg-red-600 hover:bg-red-700 text-white p-1.5 rounded-full opacity-90 transition-all cursor-pointer shadow-md"
                      title="Eliminar fotografia definitivamente"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          ) : null}
        </div>

        {/* Observaciones Generales */}
        <div>
          <label className="block text-sm font-bold text-slate-700 mb-2">
            Observaciones (Opcional)
          </label>
          <div className="relative flex items-center group">
            <Info
              size={18}
              className="absolute left-4 text-slate-400 group-focus-within:text-blue-600 transition-colors"
            />
            <input
              type="text"
              name="observaciones"
              placeholder="Ej. Vista a la calle, incluye parqueo..."
              value={formData.observaciones}
              onChange={handleChange}
              className="w-full py-3.5 pl-11 pr-4 border-2 border-slate-200 rounded-xl text-slate-900 bg-slate-50 outline-none transition-all focus:border-blue-600 focus:bg-white"
            />
          </div>
        </div>

        {/* Botones de Accion */}
        <div className="flex justify-end gap-3 pt-6 border-t border-slate-100">
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="px-6 py-3 rounded-xl font-bold text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
            >
              Cancelar
            </button>
          )}
          <button
            type="submit"
            disabled={isSubmitting}
            className="px-8 py-3 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-bold shadow-lg shadow-blue-600/20 transition-all disabled:opacity-50 active:scale-95 flex items-center gap-2 cursor-pointer"
          >
            {isSubmitting ? (
              <>
                <Loader2 size={16} className="animate-spin" /> Procesando...
              </>
            ) : departamentoAEditar ? (
              "Guardar Cambios"
            ) : (
              "Registrar Unidad"
            )}
          </button>
        </div>
      </form>

      {/* Modal de confirmacion para eliminar fotografias guardadas */}
      {fotoAEliminarId && (
        <ModalConfirmarEliminar
          isOpen={Boolean(fotoAEliminarId)}
          onClose={() => setFotoAEliminarId(null)}
          onConfirm={confirmarEliminarFoto}
          loading={eliminandoFoto}
          titulo="¿Eliminar fotografia?"
          mensaje="Esta accion eliminara la imagen del servidor Cloudinary y de la base de datos de forma permanente."
        />
      )}
    </div>
  );
}