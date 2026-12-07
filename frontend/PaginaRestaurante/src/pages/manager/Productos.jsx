import { useEffect, useMemo, useState } from 'react';
import styles from '../../assets/css/ManagerDashboard.module.css';
import ui from '../../assets/css/ManagerProductos.module.css';
import Table from '../../components/Table';
import { useAvisoSistema } from '../../components/AvisoSistema';
import { fetchCategorias } from '../../services/categorias';
import { fetchInsumos } from '../../services/insumos';
import { createProducto, fetchProductoById, fetchProductos, updateProducto } from '../../services/productos';
import { apiClient } from '../../services/apiClient';
import { getPlaceholder } from '../../config/constants';
import { PlusIcon } from '@heroicons/react/24/outline';

const ManagerProductos = () => {
  const { avisar, avisoModal } = useAvisoSistema();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [productos, setProductos] = useState([]);
  const [categorias, setCategorias] = useState([]);
  const [insumos, setInsumos] = useState([]);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [detailModalOpen, setDetailModalOpen] = useState(false);
  const [detalleProducto, setDetalleProducto] = useState(null);
  const [isEditingDetalle, setIsEditingDetalle] = useState(false);
  const [editForm, setEditForm] = useState({
    nombre: '',
    descripcion: '',
    precio: '',
    estatus: '1',
    imagenFile: null,
  });
  const [editPreviewUrl, setEditPreviewUrl] = useState('');
  const [selectedInsumos, setSelectedInsumos] = useState([]);
  const [nuevoIngredienteId, setNuevoIngredienteId] = useState('');
  const [filtroCategoria, setFiltroCategoria] = useState('');
  const [busquedaNombre, setBusquedaNombre] = useState('');

  const [form, setForm] = useState({
    id_categoria: '',
    nombre: '',
    descripcion: '',
    precio: '',
    estatus: 1,
  });

  const columns = useMemo(
    () => [
      { key: 'nombre', label: 'Nombre' },
      {
        key: 'categoria',
        label: 'Categoría',
        render: (value, row) => {
          const cat = categorias.find((c) => c.id_categoria === row.id_categoria);
          return cat?.nombre || 'N/A';
        },
      },
      {
        key: 'precio',
        label: 'Precio',
        render: (value, row) => `$${Number(row.precio).toFixed(2)}`,
      },
      {
        key: 'estatus',
        label: 'Estatus',
        render: (value) => (Number(value) === 1 ? 'Activo' : 'Inactivo'),
      },
      {
        key: 'actions',
        label: 'Acciones',
        render: (value, row) => (
          <button
            type="button"
            onClick={() => handleVerDetalle(row.id_producto)}
            className={`${ui.btn} ${ui.btnSmall}`}
          >
            Ver detalle
          </button>
        ),
      },
    ],
    [categorias]
  );

  const productosFiltrados = useMemo(() => {
    const q = busquedaNombre
      .trim()
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
    return productos.filter((p) => {
      if (filtroCategoria && String(p.id_categoria) !== String(filtroCategoria)) return false;
      if (!q) return true;
      const nombre = String(p.nombre ?? '')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '');
      return nombre.includes(q);
    });
  }, [productos, filtroCategoria, busquedaNombre]);

  useEffect(() => {
    loadData();
  }, []);

  async function loadData() {
    setLoading(true);
    setError('');
    try {
      const [prods, cats, ins] = await Promise.all([
        fetchProductos(),
        fetchCategorias({ tipo: 'producto' }),
        fetchInsumos(),
      ]);
      setProductos(prods);
      setCategorias(cats);
      setInsumos(ins);
    } catch (e) {
      setError(e?.message || 'Error al cargar datos de productos');
    } finally {
      setLoading(false);
    }
  }

  const handleChange = (e) => {
    const { name, value } = e.target;
    setForm((prev) => ({
      ...prev,
      [name]: value,
    }));
  };

  const handleVerDetalle = async (idProducto) => {
    try {
      setLoading(true);
      const data = await fetchProductoById(idProducto);
      setDetalleProducto(data);
      setSelectedInsumos(
        Array.isArray(data?.insumos)
          ? data.insumos.map((x) => ({
              id_insumo: Number(x.id_insumo),
              cantidad: Number(x.cantidad ?? 1),
              unidad_medida: x.unidad_medida ?? '',
            }))
          : []
      );
      setIsEditingDetalle(false);
      setEditForm({
        nombre: data.nombre || '',
        descripcion: data.descripcion || '',
        precio: data.precio || '',
        estatus: Number(data.estatus) === 0 ? '0' : '1',
        imagenFile: null,
      });
      setEditPreviewUrl('');
      setDetailModalOpen(true);
    } catch (e) {
      void avisar(e?.message || 'No se pudo obtener el detalle del producto');
    } finally {
      setLoading(false);
    }
  };

  const handleEditDetalleChange = (e) => {
    const { name, value } = e.target;
    setEditForm((prev) => ({
      ...prev,
      [name]: value,
    }));
  };

  const handleEditDetalleFileChange = (e) => {
    const file = e.target.files?.[0] || null;
    setEditForm((prev) => ({ ...prev, imagenFile: file }));
    if (editPreviewUrl) URL.revokeObjectURL(editPreviewUrl);
    setEditPreviewUrl(file ? URL.createObjectURL(file) : '');
  };

  const handleGuardarEdicionDetalle = async () => {
    if (!detalleProducto) return;

    try {
      setSaving(true);
      let imagenUrlToSave = detalleProducto.imagen_url || null;

      // 1) Si hay archivo nuevo, pedir URL prefirmada y subir a S3
      if (editForm.imagenFile) {
        const presign = await apiClient.post('/producto_imagen_presign.php', {
          id_producto: detalleProducto.id_producto,
          filename: editForm.imagenFile.name,
          content_type: editForm.imagenFile.type || 'image/jpeg',
        });
        if (!presign?.success) {
          throw new Error(presign?.message || 'No se pudo generar URL de carga');
        }
        const { uploadUrl, publicUrl } = presign.data || {};
        if (!uploadUrl || !publicUrl) {
          throw new Error('Respuesta inválida al generar URL de carga');
        }

        const uploadRes = await fetch(uploadUrl, {
          method: 'PUT',
          headers: { 'Content-Type': editForm.imagenFile.type || 'image/jpeg' },
          body: editForm.imagenFile,
        });
        if (!uploadRes.ok) {
          throw new Error(`Error al subir imagen a S3 (HTTP ${uploadRes.status})`);
        }
        imagenUrlToSave = publicUrl;
      }

      // 2) Guardar datos en DB
      await updateProducto(detalleProducto.id_producto, {
        nombre: editForm.nombre,
        descripcion: editForm.descripcion.trim() || null,
        precio: Number(editForm.precio),
        estatus: Number(editForm.estatus) === 0 ? 0 : 1,
        imagen_url: imagenUrlToSave,
        insumos: selectedInsumos.map((ins) => ({
          id_insumo: Number(ins.id_insumo),
          cantidad: Number(ins.cantidad) || 1,
          unidad_medida: ins.unidad_medida || null,
        })),
      });
      await loadData();
      const actualizado = await fetchProductoById(detalleProducto.id_producto);
      setDetalleProducto(actualizado);
      setSelectedInsumos(
        Array.isArray(actualizado?.insumos)
          ? actualizado.insumos.map((x) => ({
              id_insumo: Number(x.id_insumo),
              cantidad: Number(x.cantidad ?? 1),
              unidad_medida: x.unidad_medida ?? '',
            }))
          : []
      );
      setEditForm({
        nombre: actualizado.nombre || '',
        descripcion: actualizado.descripcion || '',
        precio: actualizado.precio || '',
        estatus: Number(actualizado.estatus) === 0 ? '0' : '1',
        imagenFile: null,
      });
      if (editPreviewUrl) URL.revokeObjectURL(editPreviewUrl);
      setEditPreviewUrl('');
      setIsEditingDetalle(false);
    } catch (e) {
      void avisar(e?.message || 'No se pudo actualizar el producto');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleInsumo = (insumo) => {
    setSelectedInsumos((prev) => {
      const exists = prev.find((i) => i.id_insumo === insumo.id_insumo);
      if (exists) {
        return prev.filter((i) => i.id_insumo !== insumo.id_insumo);
      }
      return [
        ...prev,
        {
          id_insumo: insumo.id_insumo,
          cantidad: 1,
          unidad_medida: '',
        },
      ];
    });
  };

  const handleInsumoDetailChange = (id_insumo, field, value) => {
    setSelectedInsumos((prev) =>
      prev.map((item) =>
        item.id_insumo === id_insumo
          ? {
              ...item,
              [field]: field === 'cantidad' ? Number(value) : value,
            }
          : item
      )
    );
  };

  const resetForm = () => {
    setForm({
      id_categoria: '',
      nombre: '',
      descripcion: '',
      precio: '',
      estatus: 1,
    });
    setSelectedInsumos([]);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.id_categoria || !form.nombre || !form.precio) {
      void avisar('Categoría, nombre y precio son obligatorios');
      return;
    }
    if (selectedInsumos.length === 0) {
      void avisar('Debe seleccionar al menos un insumo');
      return;
    }

    try {
      setSaving(true);
      const payload = {
        id_categoria: Number(form.id_categoria),
        nombre: form.nombre,
        descripcion: form.descripcion || null,
        precio: Number(form.precio),
        estatus: Number(form.estatus),
        insumos: selectedInsumos.map((ins) => ({
          id_insumo: ins.id_insumo,
          cantidad: Number(ins.cantidad) || 1,
          unidad_medida: ins.unidad_medida || null,
        })),
      };

      await createProducto(payload);
      resetForm();
      setIsModalOpen(false);
      await loadData();
    } catch (e) {
      void avisar(e?.message || 'No se pudo crear el producto');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className={styles.dashboard}>
      {avisoModal}
      <div className={ui.pageHeader}>
        <h1 className={`${styles.greeting} ${ui.pageTitle}`}>Gestión de Productos</h1>
        <button
          onClick={() => {
            resetForm();
            setIsModalOpen(true);
          }}
          className={`${ui.btn} ${ui.btnPrimary} ${ui.btnWithIcon}`}
        >
          <PlusIcon style={{ width: '20px', height: '20px' }} />
          Agregar Producto
        </button>
      </div>

      {error && (
        <div className={ui.alertError}>{error}</div>
      )}

      <div className={styles.contentSection}>
        <div className={ui.filters}>
          <label className={ui.filterField}>
            <span className={ui.label}>Categoría</span>
            <select
              className={ui.control}
              value={filtroCategoria}
              onChange={(e) => setFiltroCategoria(e.target.value)}
              aria-label="Filtrar productos por categoría"
            >
              <option value="">Todas las categorías</option>
              {categorias.map((c) => (
                <option key={c.id_categoria} value={c.id_categoria}>
                  {c.nombre}
                </option>
              ))}
            </select>
          </label>
          <label className={ui.filterField}>
            <span className={ui.label}>Buscar por nombre</span>
            <input
              type="search"
              className={ui.control}
              value={busquedaNombre}
              onChange={(e) => setBusquedaNombre(e.target.value)}
              placeholder="Ej. kushiague, combo…"
              aria-label="Buscar producto por nombre"
            />
          </label>
          {(filtroCategoria || busquedaNombre.trim()) && (
            <button
              type="button"
              className={`${ui.btn} ${ui.btnSubtle}`}
              onClick={() => {
                setFiltroCategoria('');
                setBusquedaNombre('');
              }}
            >
              Limpiar filtros
            </button>
          )}
        </div>
        <p className={ui.filterCount}>
          {productosFiltrados.length} de {productos.length} productos
        </p>
        <Table
          columns={columns}
          data={productosFiltrados}
          rowKey="id_producto"
          emptyMessage={
            loading
              ? 'Cargando productos...'
              : productos.length === 0
                ? 'No hay productos registrados'
                : 'Ningún producto coincide con la búsqueda'
          }
        />
      </div>

      {isModalOpen && (
        <div className={ui.modalOverlay}>
          <div className={ui.modal}>
            <h2 className={ui.modalTitle}>Nuevo Producto</h2>
            <form onSubmit={handleSubmit}>
              <div className={ui.formGrid}>
                <div>
                  <div className={ui.field}>
                    <label className={ui.label}>Categoría *</label>
                    <select
                      name="id_categoria"
                      value={form.id_categoria}
                      onChange={handleChange}
                      required
                      className={ui.control}
                    >
                      <option value="">Selecciona una categoría</option>
                      {categorias.map((cat) => (
                        <option key={cat.id_categoria} value={cat.id_categoria}>
                          {cat.nombre}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className={ui.field}>
                    <label className={ui.label}>Nombre *</label>
                    <input
                      type="text"
                      name="nombre"
                      value={form.nombre}
                      onChange={handleChange}
                      required
                      className={ui.control}
                    />
                  </div>

                  <div className={ui.field}>
                    <label className={ui.label}>Descripción</label>
                    <textarea
                      name="descripcion"
                      value={form.descripcion}
                      onChange={handleChange}
                      rows={3}
                      className={ui.control}
                      style={{ resize: 'vertical' }}
                    />
                  </div>
                </div>

                <div>
                  <div className={ui.field}>
                    <label className={ui.label}>Precio *</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      name="precio"
                      value={form.precio}
                      onChange={handleChange}
                      required
                      className={ui.control}
                    />
                  </div>

                  <div className={ui.field}>
                    <label className={ui.label}>Estatus</label>
                    <select
                      name="estatus"
                      value={form.estatus}
                      onChange={handleChange}
                      className={ui.control}
                    >
                      <option value={1}>Activo</option>
                      <option value={0}>Inactivo</option>
                    </select>
                  </div>
                </div>
              </div>

              <h3 style={{ marginBottom: '8px' }}>Insumos del producto</h3>
              <p className={ui.helpText} style={{ marginBottom: '8px' }}>
                Selecciona los insumos que componen el producto y define la cantidad y unidad de
                medida.
              </p>

              <div className={ui.tableBox} style={{ marginBottom: '20px' }}>
                <table className={ui.simpleTable}>
                  <thead>
                    <tr>
                      <th>Usar</th>
                      <th>Nombre</th>
                      <th>Categoría</th>
                      <th>Stock</th>
                      <th>Cantidad</th>
                      <th>Unidad</th>
                    </tr>
                  </thead>
                  <tbody>
                    {insumos.map((insumo) => {
                      const seleccionado = selectedInsumos.find(
                        (i) => i.id_insumo === insumo.id_insumo
                      );
                      return (
                        <tr key={insumo.id_insumo}>
                          <td>
                            <input
                              type="checkbox"
                              checked={!!seleccionado}
                              onChange={() => handleToggleInsumo(insumo)}
                            />
                          </td>
                          <td>{insumo.nombre}</td>
                          <td>{insumo.categoria_nombre}</td>
                          <td>{insumo.stock}</td>
                          <td>
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              disabled={!seleccionado}
                              value={seleccionado?.cantidad ?? ''}
                              onChange={(e) =>
                                handleInsumoDetailChange(
                                  insumo.id_insumo,
                                  'cantidad',
                                  e.target.value
                                )
                              }
                              className={ui.control}
                              style={{ width: '100px', padding: '8px 10px' }}
                            />
                          </td>
                          <td>
                            <input
                              type="text"
                              maxLength={50}
                              disabled={!seleccionado}
                              value={seleccionado?.unidad_medida ?? ''}
                              onChange={(e) =>
                                handleInsumoDetailChange(
                                  insumo.id_insumo,
                                  'unidad_medida',
                                  e.target.value
                                )
                              }
                              placeholder="ej. kg, pieza"
                              className={ui.control}
                              style={{ padding: '8px 10px' }}
                            />
                          </td>
                        </tr>
                      );
                    })}
                    {insumos.length === 0 && (
                      <tr>
                        <td colSpan={6} style={{ padding: '12px', textAlign: 'center' }}>
                          No hay insumos registrados.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>

              <div className={ui.footerActions}>
                <button
                  type="button"
                  onClick={() => {
                    setIsModalOpen(false);
                    resetForm();
                  }}
                  className={`${ui.btn} ${ui.btnSubtle}`}
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className={`${ui.btn} ${ui.btnPrimary}`}
                >
                  {saving ? 'Guardando...' : 'Guardar producto'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {detailModalOpen && detalleProducto && (
        <div className={ui.modalOverlay}>
          <div className={ui.modal} style={{ width: 'min(860px, 100%)' }}>
            <div className={ui.modalHeader}>
              <h2 className={ui.modalTitle}>{detalleProducto.nombre}</h2>
              <button
                type="button"
                onClick={() => {
                  setDetailModalOpen(false);
                  setDetalleProducto(null);
                }}
                className={`${ui.btn} ${ui.btnSmall}`}
              >
                Cerrar
              </button>
            </div>

            <div className={ui.detailGrid}>
              <div>
                <img
                  src={
                    editPreviewUrl
                      ? editPreviewUrl
                      : detalleProducto.imagen_url
                        ? detalleProducto.imagen_url
                        : detalleProducto.imagen
                          ? `${apiClient.resolveApiBase()}/producto_imagen.php?id=${detalleProducto.id_producto}`
                          : getPlaceholder('PRODUCT', 'MEDIUM')
                  }
                  alt={detalleProducto.nombre}
                  className={ui.productImage}
                />
              </div>

              <div>
                <p className={ui.kv}>
                  <strong>Categoría:</strong>{' '}
                  {detalleProducto.categoria_nombre || 'Sin categoría'}
                </p>

                <div className={ui.field} style={{ marginBottom: '8px' }}>
                  <label className={ui.label}>Nombre</label>
                  <input
                    type="text"
                    name="nombre"
                    value={editForm.nombre}
                    onChange={handleEditDetalleChange}
                    disabled={!isEditingDetalle}
                    className={ui.control}
                  />
                </div>

                <div className={ui.field} style={{ marginBottom: '8px' }}>
                  <label className={ui.label}>Precio</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    name="precio"
                    value={editForm.precio}
                    onChange={handleEditDetalleChange}
                    disabled={!isEditingDetalle}
                    className={ui.control}
                  />
                </div>

                <div className={ui.field} style={{ marginBottom: '8px' }}>
                  <label className={ui.label}>Imagen</label>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleEditDetalleFileChange}
                    disabled={!isEditingDetalle}
                  />
                  {isEditingDetalle && (
                    <p className={ui.helpText} style={{ marginTop: 6 }}>
                      Se subirá a S3 y se guardará la URL en la base de datos.
                    </p>
                  )}
                </div>

                <div className={ui.field} style={{ marginBottom: '8px' }}>
                  <label className={ui.label} htmlFor="detalle-estatus">
                    Disponibilidad
                  </label>
                  <select
                    id="detalle-estatus"
                    name="estatus"
                    value={editForm.estatus}
                    onChange={handleEditDetalleChange}
                    disabled={!isEditingDetalle}
                    className={ui.control}
                  >
                    <option value="1">Activo</option>
                    <option value="0">Inhabilitado</option>
                  </select>
                  {isEditingDetalle && (
                    <p className={ui.helpText} style={{ marginTop: 6 }}>
                      Un producto inhabilitado no aparece en la carta ni al crear pedidos.
                    </p>
                  )}
                </div>
              </div>
            </div>

            <div className={ui.field}>
              <label className={ui.label} htmlFor="detalle-descripcion">
                Descripción
              </label>
              <textarea
                id="detalle-descripcion"
                name="descripcion"
                value={editForm.descripcion}
                onChange={handleEditDetalleChange}
                disabled={!isEditingDetalle}
                rows={4}
                maxLength={1000}
                className={ui.control}
                style={{ resize: 'vertical', minHeight: '96px' }}
                placeholder={isEditingDetalle ? 'Escribe la descripción del producto' : 'Sin descripción'}
              />
            </div>

            <h3 style={{ marginBottom: '8px' }}>Lista de ingredientes</h3>
            {isEditingDetalle && (
              <div style={{ marginBottom: 10, display: 'flex', gap: 10, alignItems: 'flex-end', flexWrap: 'wrap' }}>
                <div className={ui.field} style={{ marginBottom: 0, minWidth: 260 }}>
                  <label className={ui.label}>Agregar ingrediente</label>
                  <select
                    className={ui.control}
                    value={nuevoIngredienteId}
                    onChange={(e) => setNuevoIngredienteId(e.target.value)}
                  >
                    <option value="">— Selecciona insumo —</option>
                    {insumos
                      .filter((i) => !selectedInsumos.some((s) => Number(s.id_insumo) === Number(i.id_insumo)))
                      .map((i) => (
                        <option key={i.id_insumo} value={i.id_insumo}>
                          {i.nombre}
                        </option>
                      ))}
                  </select>
                </div>
                <button
                  type="button"
                  className={`${ui.btn} ${ui.btnSubtle}`}
                  disabled={!nuevoIngredienteId}
                  onClick={() => {
                    const ins = insumos.find((x) => String(x.id_insumo) === String(nuevoIngredienteId));
                    if (!ins) return;
                    handleToggleInsumo(ins);
                    setNuevoIngredienteId('');
                  }}
                >
                  Agregar
                </button>
              </div>
            )}
            <div className={ui.tableBox}>
              <table className={ui.simpleTable}>
                <thead>
                  <tr>
                    <th>Ingrediente</th>
                    <th>Cantidad</th>
                    <th>Unidad</th>
                    {isEditingDetalle ? <th /> : null}
                  </tr>
                </thead>
                <tbody>
                  {(isEditingDetalle ? selectedInsumos : detalleProducto.ingredientes || []).map((row) => {
                    const isEditRow = isEditingDetalle;
                    const idInsumo = isEditRow ? Number(row.id_insumo) : Number(row.id_insumo);
                    const sel = isEditRow
                      ? row
                      : selectedInsumos.find((x) => Number(x.id_insumo) === idInsumo);
                    const insumoNombre =
                      insumos.find((x) => Number(x.id_insumo) === idInsumo)?.nombre ||
                      (row.ingrediente_nombre || row.insumo_nombre || `ID ${idInsumo}`);
                    const cantidadView = isEditRow ? sel?.cantidad : row.cantidad;
                    const unidadView = isEditRow ? sel?.unidad_medida : row.unidad_medida;
                    return (
                      <tr key={isEditRow ? `edit-${idInsumo}` : row.id_ingrediente}>
                        <td>{insumoNombre}</td>
                        <td>
                          {isEditingDetalle ? (
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              value={sel?.cantidad ?? ''}
                              onChange={(e) => handleInsumoDetailChange(idInsumo, 'cantidad', e.target.value)}
                              className={ui.control}
                              style={{ width: '110px', padding: '8px 10px' }}
                            />
                          ) : (
                            cantidadView
                          )}
                        </td>
                        <td>
                          {isEditingDetalle ? (
                            <input
                              type="text"
                              maxLength={50}
                              value={sel?.unidad_medida ?? ''}
                              onChange={(e) =>
                                handleInsumoDetailChange(idInsumo, 'unidad_medida', e.target.value)
                              }
                              placeholder="ej. kg, pieza"
                              className={ui.control}
                              style={{ padding: '8px 10px' }}
                            />
                          ) : (
                            unidadView || '-'
                          )}
                        </td>
                        {isEditingDetalle ? (
                          <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                            <button
                              type="button"
                              className={`${ui.btn} ${ui.btnSubtle}`}
                              onClick={() => {
                                const ins = insumos.find((x) => Number(x.id_insumo) === idInsumo);
                                if (!ins) {
                                  setSelectedInsumos((prev) => prev.filter((p) => Number(p.id_insumo) !== idInsumo));
                                  return;
                                }
                                handleToggleInsumo(ins);
                              }}
                            >
                              Quitar
                            </button>
                          </td>
                        ) : null}
                      </tr>
                    );
                  })}
                  {((isEditingDetalle ? selectedInsumos.length === 0 : !detalleProducto.ingredientes || detalleProducto.ingredientes.length === 0)) && (
                    <tr>
                      <td colSpan={isEditingDetalle ? 4 : 3} style={{ padding: '12px', textAlign: 'center' }}>
                        No hay ingredientes registrados para este producto.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            <div className={ui.footerActions}>
              <button
                type="button"
                onClick={() => setIsEditingDetalle((prev) => !prev)}
                className={`${ui.btn} ${ui.btnSubtle}`}
              >
                {isEditingDetalle ? 'Cancelar edición' : 'Editar producto'}
              </button>
              {isEditingDetalle && (
                <button
                  type="button"
                  onClick={handleGuardarEdicionDetalle}
                  disabled={saving}
                  className={`${ui.btn} ${ui.btnPrimary}`}
                >
                  {saving ? 'Guardando...' : 'Guardar cambios'}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default ManagerProductos;


