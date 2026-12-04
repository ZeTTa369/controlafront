import { useState, useEffect } from 'react';
import {
  FileText,
  X,
  Loader2,
  Save,
  Calendar,
  Key,
  DollarSign,
  Paperclip,
  FileUp,
  Trash2,
  ExternalLink,
  Image as ImageIcon,
} from 'lucide-react';
import toast from 'react-hot-toast';
import {
  actualizarContrato,
  obtenerDocumentosContrato,
  subirDocumentosContrato,
  eliminarDocumentoContrato,
} from '../../services/contratoService';

export function ModalEditarContrato({ isOpen, contrato, onClose, onSave }) {
  const [formData, setFormData] = useState({
    fecha_inicio: '',
    fecha_fin: '',
    monto_renta: '',
    garantia: '',
    numero_llaves: '1',
    estado: 'DIRECTO',
  });

  // Documentos existentes en BD y nuevos archivos pendientes de subir
  const [documentosExistentes, setDocumentosExistentes] = useState([]);
  const [loadingDocs, setLoadingDocs] = useState(false);
  const [eliminandoDocId, setEliminandoDocId] = useState(null);

  const [nuevosDocumentos, setNuevosDocumentos] = useState([]);
  const [etiquetaDocTemp, setEtiquetaDocTemp] = useState('Contrato Firmado Escaneado');

  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!contrato || !isOpen) return;

    setFormData({
      fecha_inicio: contrato.fecha_inicio ? String(contrato.fecha_inicio).split('T')[0] : '',
      fecha_fin: contrato.fecha_fin ? String(contrato.fecha_fin).split('T')[0] : '',
      monto_renta: String(Number(contrato.monto_renta || 0)),
      garantia: String(Number(contrato.garantia || 0)),
      numero_llaves:
        contrato.numero_llaves !== null && contrato.numero_llaves !== undefined
          ? String(contrato.numero_llaves)
          : '1',
      estado: (contrato.estado || 'DIRECTO').toUpperCase(),
    });

    setNuevosDocumentos([]);
    setEtiquetaDocTemp('Contrato Firmado Escaneado');

    const idC = contrato.id_contrato || contrato.id;
    cargarDocumentosExistentes(idC);
  }, [contrato, isOpen]);

  const cargarDocumentosExistentes = async (idC) => {
    setLoadingDocs(true);
    try {
      const docs = await obtenerDocumentosContrato(idC);
      setDocumentosExistentes(Array.isArray(docs) ? docs : []);
    } catch (error) {
      console.warn('Error al cargar documentos del contrato:', error);
      setDocumentosExistentes([]);
    } finally {
      setLoadingDocs(false);
    }
  };

  if (!isOpen || !contrato) return null;

  const idContrato = contrato.id_contrato || contrato.id;

  // Eliminar un documento ya registrado en BD
  const handleEliminarDocumentoExistente = async (doc) => {
    const idDoc = doc.id_contrato_documento || doc.id;
    if (!idDoc) return;

    setEliminandoDocId(idDoc);
    try {
      await eliminarDocumentoContrato(idDoc);
      setDocumentosExistentes((prev) =>
        prev.filter((d) => Number(d.id_contrato_documento || d.id) !== Number(idDoc))
      );
      toast.success('Documento eliminado del contrato');
    } catch (error) {
      toast.error(error.message || 'No se pudo eliminar el documento');
    } finally {
      setEliminandoDocId(null);
    }
  };

  // Seleccionar nuevos archivos locales para subir al guardar
  const handleSeleccionarNuevosArchivos = (e) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;

    const agregados = files.map((file) => ({
      id_temp: `${Date.now()}_${Math.random()}`,
      file,
      etiqueta: etiquetaDocTemp || file.name,
      esPdf: file.type === 'application/pdf',
    }));

    setNuevosDocumentos((prev) => [...prev, ...agregados]);
    toast.success(`${files.length} archivo(s) listo(s) para subir al guardar`);
    e.target.value = '';
  };

  const handleQuitarNuevoDocumento = (idTemp) => {
    setNuevosDocumentos((prev) => prev.filter((d) => d.id_temp !== idTemp));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (formData.fecha_inicio && formData.fecha_fin && formData.fecha_inicio >= formData.fecha_fin) {
      toast.error('La fecha de finalización debe ser posterior a la fecha de inicio');
      return;
    }

    setSubmitting(true);
    const toastId = toast.loading(
      nuevosDocumentos.length > 0
        ? 'Actualizando contrato y subiendo documentos...'
        : 'Actualizando datos del contrato...'
    );

    try {
      const payload = {
        fecha_inicio: formData.fecha_inicio,
        fecha_fin: formData.fecha_fin,
        monto_renta: parseFloat(formData.monto_renta) || 0,
        garantia: parseFloat(formData.garantia) || 0,
        numero_llaves: Number(formData.numero_llaves) || 0,
        estado: formData.estado,
      };

      const actualizado = await actualizarContrato(idContrato, payload);

      // Si se agregaron nuevos respaldos, subirlos al contrato
      if (nuevosDocumentos.length > 0) {
        await subirDocumentosContrato(idContrato, nuevosDocumentos);
      }

      toast.success('Contrato actualizado correctamente', { id: toastId });
      if (onSave) {
        onSave(actualizado || { ...contrato, ...payload });
      }
      if (onClose) {
        onClose();
      }
    } catch (error) {
      console.error('Error actualizando contrato:', error);
      toast.error(error.message || 'No se pudo actualizar el contrato', { id: toastId });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-slate-950/75 backdrop-blur-sm z-50 flex items-center justify-center p-4 animate-fade-in">
      <div className="bg-white rounded-3xl w-full max-w-2xl overflow-hidden shadow-2xl border border-slate-100 animate-scale-up">
        
        {/* Cabecera */}
        <div className="bg-slate-900 px-6 py-4 text-white flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-blue-600 rounded-xl text-white">
              <FileText size={20} />
            </div>
            <div>
              <h3 className="font-extrabold text-base">Editar Contrato #{idContrato}</h3>
              <p className="text-xs text-slate-400">
                Actualiza plazos, llaves entregadas, garantía, estado y documentos de respaldo
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="text-slate-400 hover:text-white p-1.5 rounded-lg transition-colors cursor-pointer"
          >
            <X size={20} />
          </button>
        </div>

        {/* Formulario */}
        <form onSubmit={handleSubmit} className="p-6 space-y-4 max-h-[82vh] overflow-y-auto">
          
          {/* Fechas de vigencia */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase mb-1.5">
                Fecha de Inicio *
              </label>
              <div className="relative flex items-center">
                <Calendar size={15} className="absolute left-3.5 text-slate-400 pointer-events-none" />
                <input
                  type="date"
                  required
                  value={formData.fecha_inicio}
                  onChange={(e) => setFormData({ ...formData, fecha_inicio: e.target.value })}
                  className="w-full py-2.5 pl-9 pr-3 border-2 border-slate-200 rounded-xl text-sm font-bold text-slate-900 outline-none focus:border-blue-600"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase mb-1.5">
                Fecha de Finalización *
              </label>
              <div className="relative flex items-center">
                <Calendar size={15} className="absolute left-3.5 text-slate-400 pointer-events-none" />
                <input
                  type="date"
                  required
                  value={formData.fecha_fin}
                  onChange={(e) => setFormData({ ...formData, fecha_fin: e.target.value })}
                  className="w-full py-2.5 pl-9 pr-3 border-2 border-slate-200 rounded-xl text-sm font-bold text-slate-900 outline-none focus:border-blue-600"
                />
              </div>
            </div>
          </div>

          {/* Alquiler y Garantia */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase mb-1.5">
                Alquiler Base ({contrato.moneda || 'BOB'}) *
              </label>
              <div className="relative flex items-center">
                <DollarSign size={15} className="absolute left-3.5 text-slate-400 pointer-events-none" />
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  value={formData.monto_renta}
                  onChange={(e) => setFormData({ ...formData, monto_renta: e.target.value })}
                  className="w-full py-2.5 pl-9 pr-3 border-2 border-slate-200 rounded-xl text-sm font-extrabold text-slate-900 outline-none focus:border-blue-600"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase mb-1.5">
                Depósito Garantía ({contrato.moneda || 'BOB'}) *
              </label>
              <div className="relative flex items-center">
                <DollarSign size={15} className="absolute left-3.5 text-slate-400 pointer-events-none" />
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  value={formData.garantia}
                  onChange={(e) => setFormData({ ...formData, garantia: e.target.value })}
                  className="w-full py-2.5 pl-9 pr-3 border-2 border-slate-200 rounded-xl text-sm font-extrabold text-slate-900 outline-none focus:border-blue-600"
                />
              </div>
            </div>
          </div>

          {/* Llaves y Estado */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase mb-1.5">
                Llaves Entregadas *
              </label>
              <div className="relative flex items-center">
                <Key size={15} className="absolute left-3.5 text-slate-400 pointer-events-none" />
                <input
                  type="number"
                  min="0"
                  required
                  value={formData.numero_llaves}
                  onChange={(e) => setFormData({ ...formData, numero_llaves: e.target.value })}
                  className="w-full py-2.5 pl-9 pr-3 border-2 border-slate-200 rounded-xl text-sm font-extrabold text-slate-900 outline-none focus:border-blue-600"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase mb-1.5">
                Tipo / Estado
              </label>
              <select
                value={formData.estado}
                onChange={(e) => setFormData({ ...formData, estado: e.target.value })}
                className="w-full py-2.5 px-3.5 border-2 border-slate-200 rounded-xl text-sm font-bold text-slate-800 outline-none focus:border-blue-600 bg-white cursor-pointer"
              >
                <option value="DIRECTO">DIRECTO</option>
                <option value="TERCEROS">TERCEROS</option>
                <option value="RENOVACION">RENOVACION</option>
                <option value="FINALIZADO">FINALIZADO</option>
              </select>
            </div>
          </div>

          {/* ================= GESTIÓN DE DOCUMENTOS DIGITALES ================= */}
          <div className="border border-slate-200 rounded-2xl p-4 bg-slate-50/70 space-y-3">
            <div>
              <h4 className="text-xs font-extrabold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                <Paperclip size={14} className="text-blue-600" /> Documentos Digitales de Respaldo
              </h4>
              <p className="text-[11px] text-slate-500">
                Visualiza, elimina o adjunta nuevos archivos PDF e imágenes al contrato
              </p>
            </div>

            {/* Documentos ya guardados en BD */}
            {loadingDocs ? (
              <div className="flex items-center gap-2 text-xs text-slate-400 py-2">
                <Loader2 size={14} className="animate-spin text-blue-600" /> Cargando documentos actuales...
              </div>
            ) : documentosExistentes.length > 0 ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {documentosExistentes.map((doc) => {
                  const idDoc = doc.id_contrato_documento || doc.id;
                  const esPdf = (doc.tipo_archivo || '').toUpperCase() === 'PDF';
                  const borrando = eliminandoDocId === idDoc;

                  return (
                    <div
                      key={idDoc}
                      className="flex items-center justify-between bg-white p-2.5 rounded-xl border border-slate-200 shadow-sm"
                    >
                      <a
                        href={doc.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center gap-2 min-w-0 pr-2 group"
                        title="Abrir documento en nueva pestaña"
                      >
                        <div
                          className={`p-1.5 rounded-lg shrink-0 ${
                            esPdf ? 'bg-red-50 text-red-600' : 'bg-blue-50 text-blue-600'
                          }`}
                        >
                          {esPdf ? <FileText size={14} /> : <ImageIcon size={14} />}
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-slate-800 truncate group-hover:text-blue-600">
                            {doc.nombre}
                          </p>
                          <span className="text-[10px] text-slate-400 uppercase font-bold inline-flex items-center gap-1">
                            {doc.tipo_archivo || 'ARCHIVO'} <ExternalLink size={10} />
                          </span>
                        </div>
                      </a>

                      <button
                        type="button"
                        disabled={borrando || submitting}
                        onClick={() => handleEliminarDocumentoExistente(doc)}
                        title="Eliminar documento"
                        className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors cursor-pointer shrink-0 disabled:opacity-50"
                      >
                        {borrando ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />}
                      </button>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="text-xs text-slate-400 bg-white/80 p-2.5 rounded-xl border border-dashed border-slate-200 text-center">
                No hay documentos adjuntos registrados en este contrato.
              </p>
            )}

            {/* Selector para agregar nuevos documentos */}
            <div className="pt-2 border-t border-slate-200/80 grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">
                  Etiqueta del Archivo
                </label>
                <select
                  value={etiquetaDocTemp}
                  onChange={(e) => setEtiquetaDocTemp(e.target.value)}
                  className="w-full py-2 px-2.5 border border-slate-300 rounded-xl text-xs font-bold bg-white outline-none focus:border-blue-600 cursor-pointer"
                >
                  <option value="CI Titular">CI Titular</option>
                  <option value="CI Habitante / Ocupante">CI Habitante / Ocupante</option>
                  <option value="Contrato Firmado Escaneado">Contrato Firmado Escaneado</option>
                  <option value="Acta de Entrega / Inventario">Acta de Entrega / Inventario</option>
                  <option value="Comprobante Garantia">Comprobante Garantia</option>
                  <option value="Otro Respaldo">Otro Respaldo</option>
                </select>
              </div>

              <div className="sm:col-span-2 flex items-end">
                <label className="w-full flex items-center justify-center gap-2 py-2 px-3 border-2 border-dashed border-blue-300 bg-blue-50/50 hover:bg-blue-50 text-blue-700 rounded-xl text-xs font-bold cursor-pointer transition-colors">
                  <FileUp size={15} />
                  <span>Añadir PDF o Imagen (JPG, PNG)</span>
                  <input
                    type="file"
                    multiple
                    accept=".pdf,image/*"
                    onChange={handleSeleccionarNuevosArchivos}
                    className="hidden"
                  />
                </label>
              </div>
            </div>

            {/* Lista de nuevos documentos pendientes de subir */}
            {nuevosDocumentos.length > 0 && (
              <div className="space-y-1.5">
                <span className="text-[11px] font-extrabold text-blue-700 block">
                  Nuevos archivos por subir ({nuevosDocumentos.length}):
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {nuevosDocumentos.map((doc) => (
                    <div
                      key={doc.id_temp}
                      className="flex items-center justify-between bg-blue-50/60 p-2 rounded-xl border border-blue-200"
                    >
                      <div className="flex items-center gap-2 min-w-0 pr-2">
                        <div
                          className={`p-1.5 rounded-lg shrink-0 ${
                            doc.esPdf ? 'bg-red-100 text-red-600' : 'bg-blue-100 text-blue-600'
                          }`}
                        >
                          {doc.esPdf ? <FileText size={13} /> : <ImageIcon size={13} />}
                        </div>
                        <div className="min-w-0">
                          <span className="inline-block px-1.5 py-0.5 text-[9px] font-extrabold rounded bg-white text-blue-800 uppercase">
                            {doc.etiqueta}
                          </span>
                          <p className="text-[11px] font-semibold text-slate-700 truncate">
                            {doc.file.name}
                          </p>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleQuitarNuevoDocumento(doc.id_temp)}
                        className="p-1 text-slate-400 hover:text-red-600 rounded-lg cursor-pointer shrink-0"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Botones */}
          <div className="flex justify-end gap-2.5 pt-4 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="px-4 py-2.5 rounded-xl font-bold text-slate-600 hover:bg-slate-100 text-xs transition-colors cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-6 py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl shadow-lg shadow-blue-600/20 text-xs disabled:opacity-50 flex items-center gap-1.5 active:scale-95 transition-all cursor-pointer"
            >
              {submitting ? (
                <>
                  <Loader2 size={15} className="animate-spin" /> Guardando...
                </>
              ) : (
                <>
                  <Save size={15} /> Guardar Cambios
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}