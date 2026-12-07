import { useCallback, useEffect, useMemo, useState } from 'react';
import { ClipboardDocumentListIcon, MinusIcon, PlusIcon, TrashIcon } from '@heroicons/react/24/outline';
import Table from '../../components/Table';
import { useAvisoSistema } from '../../components/AvisoSistema';
import {
  fetchCorteCajaDia,
  guardarCorteCajaDia,
  fetchHistorialCorteCaja,
  fetchDetalleCorteCaja,
  exportarCorteCajaCSV,
  exportarCorteCajaPDF,
} from '../../services/reportes';
import {
  fetchRepartidoresEnvio,
  updatePedidoEnvioFinalizado,
  corregirPedidoDesdeCorte,
} from '../../services/pedidos';

const METODOS_PAGO_OPCIONES = [
  { id: 1, label: 'Efectivo' },
  { id: 2, label: 'Tarjeta' },
  { id: 3, label: 'Transferencia' },
];
import styles from '../../assets/css/ManagerDashboard.module.css';
import userPedidosStyles from '../../assets/css/UserPedidos.module.css';

function todayYMDLocal() {
  const d = new Date();
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function formatDateTime(isoLike) {
  if (!isoLike) return '—';
  const d = new Date(isoLike);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('es-MX', { dateStyle: 'short', timeStyle: 'short' });
}

function textoRepartidor(row) {
  const n = (row?.nombre_repartidor || '').trim();
  if (n) return n;
  const id = Number(row?.id_colaborador_repartidor);
  if (id > 0) return `ID ${id}`;
  return '—';
}

function textoCostoEnvio(row) {
  const c = Number(row?.costo_envio ?? 0);
  return `$${c.toFixed(2)}`;
}

/** Mostrador si no hay repartidor ni cargo de envío; si hay cargo o repartidor, se considera envío. */
function etiquetaTipoEntrega(row) {
  const idRep = Number(row?.id_colaborador_repartidor);
  const costo = Number(row?.costo_envio ?? 0);
  if (idRep > 0 || costo > 0) return 'Envío a domicilio';
  return 'Mostrador / sin envío';
}

function money(n) {
  const x = Number(n || 0);
  return `$${x.toFixed(2)}`;
}

/** Tarjetas de resumen del corte (global y modal historial). */
function resumenItemsFromResumen(r) {
  if (!r) return [];
  const total = Number(r.total_ventas || 0);
  const efectivo = Number(r.total_efectivo || 0);
  const tarjeta = Number(r.total_tarjeta || 0);
  const transfer = Number(r.total_transferencia || 0);
  const costoEnvio = Number(r.total_costo_envio || 0);
  const neto =
    r.total_neto != null && r.total_neto !== ''
      ? Number(r.total_neto)
      : total - costoEnvio - tarjeta - transfer;
  const numConRep = Number(r.num_envios_con_repartidor ?? 0);
  const makis = Number(r.total_unidades_makis ?? 0);
  const postres = Number(r.total_unidades_postres ?? 0);
  const bebidas = Number(r.total_unidades_bebidas ?? 0);
  const kushiaguesQueso = Number(r.total_unidades_kushiagues_queso ?? 0);
  const arrozYakimeshi = Number(r.total_unidades_arroz_yakimeshi ?? 0);
  const resPolloDoble = Number(r.total_unidades_res_pollo_doble ?? 0);
  const resSolo = Number(r.total_unidades_res ?? 0);
  const polloSolo = Number(r.total_unidades_pollo ?? 0);
  return [
    { label: 'Pedidos', value: String(r.num_pedidos ?? 0) },
    {
      label: 'Makis vendidos (uds.)',
      value: String(makis),
      hint: 'Suma de cantidades en pedidos; productos con categoría 1, 5, 6 u 7',
    },
    {
      label: 'Postres vendidos (uds.)',
      value: String(postres),
      hint: 'Suma de cantidades en pedidos; productos con categoría 8',
    },
    {
      label: 'Bebidas vendidas (uds.)',
      value: String(bebidas),
      hint: 'Suma de cantidades en pedidos; productos con categoría 12 (Bebidas)',
    },
    {
      label: 'Kushiagues de Queso (uds.)',
      value: String(kushiaguesQueso),
      hint: 'Suma de cantidades del producto «Kushiagues de Queso»',
    },
    {
      label: 'Arroz Yakimeshi (uds.)',
      value: String(arrozYakimeshi),
      hint: 'Suma de cantidades de todos los productos cuyo nombre contiene «Arroz Yakimeshi»',
    },
    {
      label: 'Productos con res/pollo (uds.)',
      value: String(resPolloDoble),
      hint: 'Suma por ingrediente: si un producto tiene Res y Pollo, cuenta doble (pp.cantidad * 2).',
    },
    { label: '…solo Res (uds.)', value: String(resSolo) },
    { label: '…solo Pollo (uds.)', value: String(polloSolo) },
    { label: 'Total ventas', value: money(total) },
    { label: 'Efectivo', value: money(efectivo) },
    { label: 'Tarjeta', value: money(tarjeta) },
    { label: 'Transferencias', value: money(transfer) },
    { label: 'Cargo envíos (suma)', value: money(costoEnvio) },
    {
      label: 'Neto (ventas − envíos − tarjeta − transf.)',
      value: money(neto),
      hint: 'Total ventas menos suma de cargos de envío, ventas pagadas con tarjeta y con transferencia/otros',
    },
    { label: 'Pedidos con repartidor', value: String(numConRep) },
  ];
}

const Reportes = () => {
  const { avisar, confirmar, avisoModal } = useAvisoSistema();
  const [fecha, setFecha] = useState(todayYMDLocal());
  const [finalizados, setFinalizados] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [reporte, setReporte] = useState(null);
  const [idCorteCaja, setIdCorteCaja] = useState(null);
  const [modalDetallePedido, setModalDetallePedido] = useState(null);
  const [repartidoresCorte, setRepartidoresCorte] = useState([]);
  const [loadingRepartidoresCorte, setLoadingRepartidoresCorte] = useState(false);
  const [formEnvioCorte, setFormEnvioCorte] = useState({
    tipo_entrega: 'pickup',
    id_colaborador_repartidor: '',
    costo_envio: '',
  });
  const [guardandoEnvioCorte, setGuardandoEnvioCorte] = useState(false);
  const [formNotaCorte, setFormNotaCorte] = useState({
    id_pedido: null,
    nombre_cliente: '',
    notas: '',
    id_metodo_pago: '1',
    lineas: [],
  });
  const [guardandoNotaCorte, setGuardandoNotaCorte] = useState(false);

  const [loadingHistorial, setLoadingHistorial] = useState(false);
  const [errorHistorial, setErrorHistorial] = useState('');
  const [historialCortes, setHistorialCortes] = useState([]);

  const [loadingDetalleCorte, setLoadingDetalleCorte] = useState(false);
  const [modalCorteCaja, setModalCorteCaja] = useState(null); // reporte completo del corte

  const generarReporte = useCallback(async () => {
    setLoading(true);
    setError('');
    setIdCorteCaja(null);
    try {
      const data = await fetchCorteCajaDia({ fecha, finalizados });
      setReporte(data);
    } catch (e) {
      setError(e?.message || 'No se pudo generar el reporte');
    } finally {
      setLoading(false);
    }
  }, [fecha, finalizados]);

  const refrescarReporteMismoDia = useCallback(async () => {
    const data = await fetchCorteCajaDia({ fecha, finalizados });
    setReporte(data);
    return data;
  }, [fecha, finalizados]);

  useEffect(() => {
    generarReporte();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const cargarHistorial = useCallback(async () => {
    setLoadingHistorial(true);
    setErrorHistorial('');
    try {
      const items = await fetchHistorialCorteCaja({ limit: 50, offset: 0 });
      setHistorialCortes(items);
    } catch (e) {
      setErrorHistorial(e?.message || 'No se pudo cargar el historial de cortes');
    } finally {
      setLoadingHistorial(false);
    }
  }, []);

  useEffect(() => {
    cargarHistorial();
  }, [cargarHistorial]);

  useEffect(() => {
    const row = modalDetallePedido;
    if (!row?.id_pedido) return undefined;
    const idRep = Number(row.id_colaborador_repartidor);
    const costo = Number(row.costo_envio ?? 0);
    const isEnvio = idRep > 0 || costo > 0;
    setFormEnvioCorte({
      tipo_entrega: isEnvio ? 'envio' : 'pickup',
      id_colaborador_repartidor: idRep > 0 ? String(idRep) : '',
      costo_envio: isEnvio ? String(costo) : '',
    });
    setFormNotaCorte({
      id_pedido: row.id_pedido,
      nombre_cliente: row.nombre_cliente || '',
      notas: row.notas || '',
      id_metodo_pago: String(Number(row.id_metodo_pago) > 0 ? Number(row.id_metodo_pago) : 1),
      lineas: Array.isArray(row.lineas)
        ? row.lineas.map((l) => ({
            id_producto: l.id_producto,
            nombre_producto: l.nombre_producto,
            cantidad: String(Math.max(1, parseInt(l.cantidad, 10) || 1)),
            precio_unitario: Number(l.precio_unitario) || 0,
          }))
        : [],
    });
    let cancelled = false;
    setLoadingRepartidoresCorte(true);
    (async () => {
      try {
        const lista = await fetchRepartidoresEnvio();
        if (!cancelled) setRepartidoresCorte(lista);
      } catch {
        if (!cancelled) setRepartidoresCorte([]);
      } finally {
        if (!cancelled) setLoadingRepartidoresCorte(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [
    modalDetallePedido?.id_pedido,
    modalDetallePedido?.id_colaborador_repartidor,
    modalDetallePedido?.costo_envio,
    modalDetallePedido?.nombre_cliente,
    modalDetallePedido?.notas,
    modalDetallePedido?.total,
    modalDetallePedido?.id_metodo_pago,
  ]);

  const guardarEnvioDesdeCorte = useCallback(async () => {
    const row = modalDetallePedido;
    if (!row?.id_pedido) return;
    const idPedido = row.id_pedido;
    if (formEnvioCorte.tipo_entrega === 'envio') {
      const idRep = Number(formEnvioCorte.id_colaborador_repartidor);
      if (!idRep) {
        void avisar('Selecciona un repartidor para el envío');
        return;
      }
      const raw = String(formEnvioCorte.costo_envio ?? '').trim().replace(',', '.');
      const costo = raw === '' ? 0 : parseFloat(raw);
      if (Number.isNaN(costo) || costo < 0) {
        void avisar('Indica un precio de envío válido (0 o mayor)');
        return;
      }
      setGuardandoEnvioCorte(true);
      try {
        await updatePedidoEnvioFinalizado({
          id_pedido: idPedido,
          id_colaborador_repartidor: idRep,
          costo_envio: costo,
        });
        const data = await refrescarReporteMismoDia();
        const p = Array.isArray(data?.pedidos)
          ? data.pedidos.find((x) => Number(x.id_pedido) === Number(idPedido))
          : null;
        if (p) setModalDetallePedido(p);
      } catch (e) {
        void avisar(e?.message || 'No se pudo guardar');
      } finally {
        setGuardandoEnvioCorte(false);
      }
      return;
    }
    setGuardandoEnvioCorte(true);
    try {
      await updatePedidoEnvioFinalizado({
        id_pedido: idPedido,
        id_colaborador_repartidor: null,
        costo_envio: 0,
      });
      const data = await refrescarReporteMismoDia();
      const p = Array.isArray(data?.pedidos)
        ? data.pedidos.find((x) => Number(x.id_pedido) === Number(idPedido))
        : null;
      if (p) setModalDetallePedido(p);
    } catch (e) {
      void avisar(e?.message || 'No se pudo guardar');
    } finally {
      setGuardandoEnvioCorte(false);
    }
  }, [modalDetallePedido, formEnvioCorte, refrescarReporteMismoDia]);

  const guardarNotaDesdeCorte = useCallback(async () => {
    const row = modalDetallePedido;
    if (!row?.id_pedido) return;
    const nombre = String(formNotaCorte.nombre_cliente || '').trim();
    if (!nombre) {
      void avisar('Indica el nombre del cliente');
      return;
    }
    const lineas = (formNotaCorte.lineas || []).map((l) => ({
      id_producto: Number(l.id_producto),
      cantidad: Number.parseInt(String(l.cantidad), 10),
    }));
    if (lineas.some((l) => !l.id_producto || !Number.isFinite(l.cantidad) || l.cantidad < 1)) {
      void avisar('Cada producto debe tener una cantidad de 1 o más');
      return;
    }
    const payload = {
      id_pedido: row.id_pedido,
      nombre_cliente: nombre,
      notas: formNotaCorte.notas || '',
      lineas,
    };
    if (Number(row.pago_dividido) !== 1) {
      payload.id_metodo_pago = Number(formNotaCorte.id_metodo_pago);
    }
    setGuardandoNotaCorte(true);
    try {
      await corregirPedidoDesdeCorte(payload);
      const data = await refrescarReporteMismoDia();
      const p = Array.isArray(data?.pedidos)
        ? data.pedidos.find((x) => Number(x.id_pedido) === Number(row.id_pedido))
        : null;
      if (p) setModalDetallePedido(p);
    } catch (e) {
      void avisar(e?.message || 'No se pudo guardar la corrección');
    } finally {
      setGuardandoNotaCorte(false);
    }
  }, [modalDetallePedido, formNotaCorte, refrescarReporteMismoDia]);

  const guardarCorte = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await guardarCorteCajaDia({ fecha, finalizados });
      setReporte(res?.reporte || null);
      setIdCorteCaja(res?.id_corte_caja ?? null);
    } catch (e) {
      setError(e?.message || 'No se pudo guardar el corte de caja');
    } finally {
      setLoading(false);
    }
  }, [fecha, finalizados]);

  const resumenCards = useMemo(() => resumenItemsFromResumen(reporte?.resumen), [reporte]);

  const columnsPorRepartidor = useMemo(
    () => [
      { key: 'nombre_repartidor', label: 'Repartidor' },
      {
        key: 'num_pedidos',
        label: '# Pedidos',
        render: (_, row) => String(row?.num_pedidos ?? row?.num_envios ?? 0),
      },
      { key: 'total_envio', label: 'Total envío', render: (v) => money(v) },
    ],
    []
  );

  const columnsPorBebida = useMemo(
    () => [
      { key: 'nombre_producto', label: 'Bebida' },
      {
        key: 'unidades',
        label: 'Unidades',
        render: (v) => String(Number(v || 0)),
      },
    ],
    []
  );

  const columnsPorArrozYakimeshi = useMemo(
    () => [
      { key: 'nombre_producto', label: 'Producto' },
      {
        key: 'unidades',
        label: 'Unidades',
        render: (v) => String(Number(v || 0)),
      },
    ],
    []
  );

  const columnsPedidos = useMemo(
    () => [
      { key: 'id_pedido', label: 'Pedido' },
      {
        key: 'hora_entrada',
        label: 'Hora entrada',
        render: (v) => formatDateTime(v),
      },
      { key: 'nombre_cliente', label: 'Cliente' },
      {
        key: 'tiene_nota',
        label: 'Nota',
        render: (v) => (Number(v) === 1 ? 'Sí' : '—'),
      },
      {
        key: 'nombre_mesero',
        label: 'Mesero',
        render: (v) => (v && String(v).trim() !== '' ? v : 'Sin mesero'),
      },
      {
        key: 'nombre_repartidor',
        label: 'Repartidor',
        render: (_, row) => textoRepartidor(row),
      },
      {
        key: 'costo_envio',
        label: 'Envío',
        render: (_, row) => textoCostoEnvio(row),
      },
      {
        key: 'metodo_pago_nombre',
        label: 'Pago',
        render: (v, row) => (v ? v : row.id_metodo_pago === 2 ? 'Tarjeta' : 'Efectivo'),
      },
      {
        key: 'total',
        label: 'Total',
        render: (v) => `$${Number(v || 0).toFixed(2)}`,
      },
      {
        key: 'acciones',
        label: '',
        render: (_, row) => (
          <button
            type="button"
            className={userPedidosStyles.modalActionBtn}
            style={{
              padding: '8px 12px',
              borderRadius: 8,
              border: '1px solid var(--color-border)',
              background: 'transparent',
              color: 'var(--color-text)',
              width: 'auto',
              alignSelf: 'center',
            }}
            disabled={loading || loadingDetalleCorte}
            onClick={(e) => {
              e.stopPropagation();
              setModalDetallePedido(row);
            }}
          >
            Ver detalle
          </button>
        ),
      },
    ],
    [loading, loadingDetalleCorte]
  );

  const columnsHistorial = useMemo(
    () => [
      { key: 'id_corte_caja', label: 'ID' },
      { key: 'fecha', label: 'Fecha' },
      {
        key: 'finalizados',
        label: 'Tipo',
        render: (v) => (((v ?? 1) === 1 || v === true) ? 'Finalizados' : 'Todos'),
      },
      {
        key: 'num_pedidos',
        label: '# Pedidos',
        render: (v) => String(v ?? 0),
      },
      {
        key: 'total_ventas',
        label: 'Total ventas',
        render: (v) => `$${Number(v || 0).toFixed(2)}`,
      },
      {
        key: 'realizado_por_nombre',
        label: 'Realizado por',
        render: (v) => v || 'N/D',
      },
      {
        key: 'acciones',
        label: '',
        render: (_, row) => (
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              className={userPedidosStyles.modalActionBtn}
              style={{ padding: '8px 10px', borderRadius: 8, border: '1px solid var(--color-border)', width: 'auto' }}
              disabled={loadingDetalleCorte}
              onClick={async (e) => {
                e.stopPropagation();
                setLoadingDetalleCorte(true);
                try {
                  const detalle = await fetchDetalleCorteCaja(row.id_corte_caja);
                  setModalCorteCaja(detalle);
                } catch (err) {
                  void avisar(err?.message || 'No se pudo cargar el detalle del corte');
                } finally {
                  setLoadingDetalleCorte(false);
                }
              }}
            >
              Ver
            </button>
            <button
              type="button"
              className={userPedidosStyles.modalActionBtn}
              style={{ padding: '8px 10px', borderRadius: 8, border: '1px solid var(--color-border)', width: 'auto' }}
              disabled={loadingDetalleCorte}
              onClick={async (e) => {
                e.stopPropagation();
                try {
                  await exportarCorteCajaCSV(row.id_corte_caja);
                } catch (err) {
                  void avisar(err?.message || 'No se pudo exportar CSV');
                }
              }}
            >
              CSV
            </button>
            <button
              type="button"
              className={userPedidosStyles.modalActionBtn}
              style={{ padding: '8px 10px', borderRadius: 8, border: '1px solid var(--color-border)', width: 'auto' }}
              disabled={loadingDetalleCorte}
              onClick={async (e) => {
                e.stopPropagation();
                try {
                  await exportarCorteCajaPDF(row.id_corte_caja);
                } catch (err) {
                  void avisar(err?.message || 'No se pudo exportar PDF');
                }
              }}
            >
              PDF
            </button>
          </div>
        ),
      },
    ],
    [loadingDetalleCorte]
  );

  return (
    <div className={styles.dashboard}>
      {avisoModal}
      <div className={styles.contentSection}>
        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap' }}>
          <div>
            <h1 className={styles.greeting} style={{ marginBottom: 6 }}>
              Reportes
            </h1>
            <p style={{ margin: 0, color: 'var(--color-text-light)', fontSize: 'var(--font-size-base)' }}>
              Corte de caja: extrae el reporte completo de la venta del día.
            </p>
          </div>
          <div style={{ color: 'var(--color-text-light)', display: 'flex', gap: 10, alignItems: 'center' }}>
            <ClipboardDocumentListIcon style={{ width: 22, height: 22 }} aria-hidden="true" />
          </div>
        </div>

        <div style={{ marginTop: 18, display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'flex-end', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'flex-end' }}>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <span style={{ fontWeight: 600, color: 'var(--color-text)' }}>Fecha</span>
              <input
                type="date"
                value={fecha}
                onChange={(e) => setFecha(e.target.value)}
                style={{ padding: '10px 12px', borderRadius: 8, border: '1px solid var(--color-border)', background: 'var(--color-background)' }}
              />
            </label>
            <label style={{ display: 'flex', gap: 10, alignItems: 'center', paddingBottom: 10, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={finalizados}
                onChange={(e) => setFinalizados(e.target.checked)}
              />
              <span style={{ color: 'var(--color-text-light)' }}>Solo finalizados (status=1)</span>
            </label>
          </div>

          <button
            type="button"
            className={userPedidosStyles.primaryButton}
            disabled={loading}
            onClick={guardarCorte}
          >
            {loading ? 'Guardando…' : 'Generar y guardar corte de caja'}
          </button>
        </div>

        {error && (
          <div style={{ marginTop: 14, padding: 12, background: '#fee2e2', color: '#dc2626', borderRadius: 8 }}>
            {error}
          </div>
        )}

        {reporte && (
          <>
            {idCorteCaja != null ? (
              <div style={{ marginTop: 14, padding: 12, background: '#dcfce7', color: '#166534', borderRadius: 8, fontWeight: 700 }}>
                Corte de caja guardado correctamente. ID: {idCorteCaja}
              </div>
            ) : null}
            <div style={{ marginTop: 18, display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 12 }}>
              {resumenCards.map((c, idx) => (
                <div
                  key={`${c.label}-${idx}`}
                  title={c.hint || undefined}
                  style={{
                    background: 'var(--color-background)',
                    borderRadius: 12,
                    boxShadow: 'var(--shadow-sm)',
                    padding: 14,
                    border:
                      c.label.startsWith('Neto') ? '2px solid var(--color-primary)' : '1px solid var(--color-border)',
                  }}
                >
                  <div style={{ color: 'var(--color-text-light)', fontSize: 'var(--font-size-small)', fontWeight: 600 }}>
                    {c.label}
                  </div>
                  <div style={{ color: 'var(--color-text)', fontWeight: 700, fontSize: 'var(--font-size-large)', marginTop: 8 }}>
                    {c.value}
                  </div>
                </div>
              ))}
            </div>

            <div style={{ marginTop: 22 }}>
              <h2 className={styles.sectionTitle} style={{ marginBottom: 8 }}>
                Bebidas vendidas
              </h2>
              <p style={{ margin: '0 0 12px', color: 'var(--color-text-light)', fontSize: 'var(--font-size-small)' }}>
                Conteo de unidades de productos de la categoría <strong>Bebidas</strong> (id 12). Total del día:{' '}
                <strong>{Number(reporte?.resumen?.total_unidades_bebidas ?? 0)}</strong> uds.
              </p>
              <div className={styles.contentSection} style={{ padding: 0 }}>
                <Table
                  columns={columnsPorBebida}
                  data={Array.isArray(reporte.por_bebida) ? reporte.por_bebida : []}
                  rowKey="id_producto"
                  emptyMessage="No hay bebidas vendidas en el periodo seleccionado"
                />
              </div>
            </div>

            <div style={{ marginTop: 22 }}>
              <h2 className={styles.sectionTitle} style={{ marginBottom: 8 }}>
                Arroz Yakimeshi vendido
              </h2>
              <p style={{ margin: '0 0 12px', color: 'var(--color-text-light)', fontSize: 'var(--font-size-small)' }}>
                Conteo de unidades de todos los productos cuyo nombre contiene <strong>Arroz Yakimeshi</strong>. Total del día:{' '}
                <strong>{Number(reporte?.resumen?.total_unidades_arroz_yakimeshi ?? 0)}</strong> uds.
              </p>
              <div className={styles.contentSection} style={{ padding: 0 }}>
                <Table
                  columns={columnsPorArrozYakimeshi}
                  data={Array.isArray(reporte.por_arroz_yakimeshi) ? reporte.por_arroz_yakimeshi : []}
                  rowKey="id_producto"
                  emptyMessage="No hay Arroz Yakimeshi vendido en el periodo seleccionado"
                />
              </div>
            </div>

            <div style={{ marginTop: 22 }}>
              <h2 className={styles.sectionTitle} style={{ marginBottom: 8 }}>
                Por repartidor (pedidos con cargo de envío)
              </h2>
              <p style={{ margin: '0 0 12px', color: 'var(--color-text-light)', fontSize: 'var(--font-size-small)' }}>
                Pedidos con <strong>costo de envío &gt; 0</strong> y repartidor asignado: solo cantidad de pedidos y suma del
                cargo de envío (control de reparto).
              </p>
              <div className={styles.contentSection} style={{ padding: 0 }}>
                <Table
                  columns={columnsPorRepartidor}
                  data={Array.isArray(reporte.por_repartidor) ? reporte.por_repartidor : []}
                  rowKey="id_colaborador_repartidor"
                  emptyMessage="No hay pedidos con envío en el periodo seleccionado"
                />
              </div>
            </div>

            <div style={{ marginTop: 18 }}>
              <h2 className={styles.sectionTitle} style={{ marginBottom: 8 }}>
                Pedidos con nota
              </h2>
              <p style={{ margin: '0 0 12px', color: 'var(--color-text-light)', fontSize: 'var(--font-size-small)' }}>
                Marcados al cerrar el pedido para revisarlos con calma. Cualquier pedido del día se puede corregir desde «Ver detalle».
              </p>
              <div className={styles.contentSection} style={{ padding: 0 }}>
                <Table
                  columns={columnsPedidos}
                  data={(Array.isArray(reporte.pedidos) ? reporte.pedidos : []).filter(
                    (p) => Number(p.tiene_nota) === 1
                  )}
                  rowKey="id_pedido"
                  emptyMessage="Ningún pedido del día está marcado con nota"
                />
              </div>
            </div>

            <div style={{ marginTop: 18 }}>
              <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
                <h2 className={styles.sectionTitle} style={{ marginBottom: 0 }}>
                  Pedidos del día ({reporte.fecha})
                </h2>
              </div>
              <div className={styles.contentSection} style={{ padding: 0, marginTop: 12 }}>
                <Table
                  columns={columnsPedidos}
                  data={reporte.pedidos}
                  rowKey="id_pedido"
                  emptyMessage={loading ? 'Cargando…' : 'No hay pedidos para el día seleccionado'}
                />
              </div>
            </div>

            {modalDetallePedido && (
              <div
                className={userPedidosStyles.modalOverlayNestedTop}
                role="presentation"
                onClick={() => setModalDetallePedido(null)}
              >
                <div
                  className={userPedidosStyles.modalBoxEditor}
                  role="dialog"
                  aria-modal="true"
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className={userPedidosStyles.modalEditorBack}>
                    <button type="button" className={userPedidosStyles.catalogBackBtn} onClick={() => setModalDetallePedido(null)}>
                      Volver
                    </button>
                  </div>
                  <h2 className={userPedidosStyles.modalEditorTitle} style={{ marginTop: 0 }}>
                    Pedido #{modalDetallePedido.id_pedido} · {modalDetallePedido.nombre_cliente}
                  </h2>

                  <div style={{ marginTop: 12, color: 'var(--color-text-light)', fontSize: 'var(--font-size-small)' }}>
                    <div>Mesero: {modalDetallePedido.nombre_mesero || 'Sin mesero'}</div>
                    <div>Pago: {modalDetallePedido.metodo_pago_nombre || (modalDetallePedido.id_metodo_pago === 2 ? 'Tarjeta' : 'Efectivo')}</div>
                    <div>Entrada: {formatDateTime(modalDetallePedido.hora_entrada)}</div>
                    {modalDetallePedido.hora_salida ? <div>Salida: {formatDateTime(modalDetallePedido.hora_salida)}</div> : null}
                  </div>

                  <div
                    style={{
                      marginTop: 14,
                      padding: 12,
                      borderRadius: 8,
                      border: '1px solid var(--color-border)',
                      background: 'var(--color-background)',
                    }}
                  >
                    <div style={{ fontWeight: 700, color: 'var(--color-text)', marginBottom: 8, fontSize: 'var(--font-size-base)' }}>
                      Envío y repartidor
                    </div>
                    <p style={{ margin: '0 0 10px', color: 'var(--color-text-light)', fontSize: 'var(--font-size-small)' }}>
                      Corrige repartidor y cargo de envío (actualiza el total del pedido).
                    </p>
                    <fieldset className={userPedidosStyles.formFieldset}>
                      <div className={userPedidosStyles.radioRow}>
                        <label className={userPedidosStyles.radioLabel}>
                          <input
                            type="radio"
                            name="tipo_entrega_corte"
                            checked={formEnvioCorte.tipo_entrega === 'pickup'}
                            onChange={() =>
                              setFormEnvioCorte((prev) => ({
                                ...prev,
                                tipo_entrega: 'pickup',
                                id_colaborador_repartidor: '',
                                costo_envio: '',
                              }))
                            }
                            disabled={guardandoEnvioCorte}
                          />
                          Mostrador / sin envío
                        </label>
                        <label className={userPedidosStyles.radioLabel}>
                          <input
                            type="radio"
                            name="tipo_entrega_corte"
                            checked={formEnvioCorte.tipo_entrega === 'envio'}
                            onChange={() =>
                              setFormEnvioCorte((prev) => ({ ...prev, tipo_entrega: 'envio' }))
                            }
                            disabled={guardandoEnvioCorte}
                          />
                          Envío a domicilio
                        </label>
                      </div>
                    </fieldset>
                    {formEnvioCorte.tipo_entrega === 'envio' ? (
                      <>
                        <div className={userPedidosStyles.formGroup}>
                          <label className={userPedidosStyles.formLabel} htmlFor="corte-repartidor">
                            Repartidor *
                          </label>
                          <select
                            id="corte-repartidor"
                            className={userPedidosStyles.formSelect}
                            value={formEnvioCorte.id_colaborador_repartidor}
                            onChange={(e) =>
                              setFormEnvioCorte((prev) => ({
                                ...prev,
                                id_colaborador_repartidor: e.target.value,
                              }))
                            }
                            disabled={loadingRepartidoresCorte || guardandoEnvioCorte}
                          >
                            <option value="">
                              {loadingRepartidoresCorte ? 'Cargando…' : '— Selecciona repartidor —'}
                            </option>
                            {repartidoresCorte.map((r) => (
                              <option key={r.id_colaborador} value={r.id_colaborador}>
                                {`${r.nombre || ''} ${r.apellido || ''}`.trim() ||
                                  `ID ${r.id_colaborador}`}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div className={userPedidosStyles.formGroup}>
                          <label className={userPedidosStyles.formLabel} htmlFor="corte-costo-envio">
                            Precio de envío *
                          </label>
                          <input
                            id="corte-costo-envio"
                            type="number"
                            min={0}
                            step={0.01}
                            className={userPedidosStyles.formInput}
                            value={formEnvioCorte.costo_envio}
                            onChange={(e) =>
                              setFormEnvioCorte((prev) => ({ ...prev, costo_envio: e.target.value }))
                            }
                            disabled={guardandoEnvioCorte}
                          />
                        </div>
                      </>
                    ) : null}
                    <div style={{ marginTop: 10 }}>
                      <button
                        type="button"
                        className={userPedidosStyles.primaryButton}
                        disabled={guardandoEnvioCorte || loadingRepartidoresCorte}
                        onClick={guardarEnvioDesdeCorte}
                      >
                        {guardandoEnvioCorte ? 'Guardando…' : 'Guardar repartidor / envío'}
                      </button>
                    </div>
                    <div
                      style={{
                        marginTop: 12,
                        paddingTop: 10,
                        borderTop: '1px solid var(--color-border)',
                        color: 'var(--color-text-light)',
                        fontSize: 'var(--font-size-small)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 4,
                      }}
                    >
                      <div>
                        <strong>Actual en sistema:</strong> {etiquetaTipoEntrega(modalDetallePedido)} · Repartidor:{' '}
                        {textoRepartidor(modalDetallePedido)} · Envío: {textoCostoEnvio(modalDetallePedido)}
                      </div>
                    </div>
                  </div>

                  <div style={{ marginTop: 14 }}>
                      <div
                        style={{
                          marginBottom: 14,
                          padding: 12,
                          borderRadius: 8,
                          border: '1px solid var(--color-border)',
                          background: 'var(--color-background)',
                        }}
                      >
                        <div style={{ fontWeight: 700, color: 'var(--color-text)', marginBottom: 8 }}>
                          Corrección del pedido
                        </div>
                        <p style={{ margin: '0 0 10px', color: 'var(--color-text-light)', fontSize: 'var(--font-size-small)' }}>
                          {Number(modalDetallePedido.tiene_nota) === 1
                            ? 'Este pedido se marcó con nota al cerrarlo. '
                            : ''}
                          Cambia cliente, nota, pago, cantidades o quita productos. El precio con el que se cobró
                          cada producto se conserva.
                        </p>
                        <div className={userPedidosStyles.formGroup}>
                          <label className={userPedidosStyles.formLabel} htmlFor="nota-cliente">
                            Cliente
                          </label>
                          <input
                            id="nota-cliente"
                            className={userPedidosStyles.formInput}
                            value={formNotaCorte.nombre_cliente}
                            onChange={(e) =>
                              setFormNotaCorte((prev) => ({ ...prev, nombre_cliente: e.target.value }))
                            }
                            disabled={guardandoNotaCorte}
                          />
                        </div>
                        <div className={userPedidosStyles.formGroup}>
                          <label className={userPedidosStyles.formLabel} htmlFor="nota-texto">
                            Nota
                          </label>
                          <textarea
                            id="nota-texto"
                            className={userPedidosStyles.formTextarea}
                            value={formNotaCorte.notas}
                            onChange={(e) =>
                              setFormNotaCorte((prev) => ({ ...prev, notas: e.target.value }))
                            }
                            disabled={guardandoNotaCorte}
                          />
                        </div>
                        {Number(modalDetallePedido.pago_dividido) === 1 ? (
                          <p className={userPedidosStyles.formHint}>
                            El pago está dividido. El método no se cambia desde el corte.
                          </p>
                        ) : (
                          <div className={userPedidosStyles.formGroup}>
                            <label className={userPedidosStyles.formLabel} htmlFor="nota-pago">
                              Tipo de pago
                            </label>
                            <select
                              id="nota-pago"
                              className={userPedidosStyles.formSelect}
                              value={formNotaCorte.id_metodo_pago}
                              onChange={(e) =>
                                setFormNotaCorte((prev) => ({ ...prev, id_metodo_pago: e.target.value }))
                              }
                              disabled={guardandoNotaCorte}
                            >
                              {METODOS_PAGO_OPCIONES.map((m) => (
                                <option key={m.id} value={String(m.id)}>
                                  {m.label}
                                </option>
                              ))}
                            </select>
                          </div>
                        )}
                      </div>
                      <div style={{ marginTop: 4 }}>
                        <div style={{ fontWeight: 700, color: 'var(--color-text)', marginBottom: 8 }}>
                          Productos
                        </div>
                        {Number(formNotaCorte.id_pedido) === Number(modalDetallePedido.id_pedido) &&
                        formNotaCorte.lineas.length > 0 ? (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                            {formNotaCorte.lineas.map((l) => {
                              const cantidad = Math.max(1, parseInt(l.cantidad, 10) || 1);
                              const subtotal = (Number(l.precio_unitario) || 0) * cantidad;
                              return (
                                <div
                                  key={l.id_producto}
                                  style={{
                                    display: 'flex',
                                    flexWrap: 'wrap',
                                    alignItems: 'center',
                                    gap: 10,
                                    padding: '10px 0',
                                    borderBottom: '1px solid var(--color-border)',
                                  }}
                                >
                                  <div className={userPedidosStyles.qtyControl}>
                                    <button
                                      type="button"
                                      className={userPedidosStyles.qtyBtn}
                                      aria-label={`Reducir cantidad de ${l.nombre_producto}`}
                                      disabled={guardandoNotaCorte || cantidad <= 1}
                                      onClick={() =>
                                        setFormNotaCorte((prev) => ({
                                          ...prev,
                                          lineas: prev.lineas.map((x) =>
                                            Number(x.id_producto) === Number(l.id_producto)
                                              ? { ...x, cantidad: String(cantidad - 1) }
                                              : x
                                          ),
                                        }))
                                      }
                                    >
                                      <MinusIcon aria-hidden />
                                    </button>
                                    <input
                                      type="text"
                                      inputMode="numeric"
                                      aria-label={`Cantidad de ${l.nombre_producto}`}
                                      className={userPedidosStyles.qtyInput}
                                      value={String(cantidad)}
                                      onChange={(e) => {
                                        const digits = e.target.value.replace(/\D/g, '');
                                        setFormNotaCorte((prev) => ({
                                          ...prev,
                                          lineas: prev.lineas.map((x) =>
                                            Number(x.id_producto) === Number(l.id_producto)
                                              ? { ...x, cantidad: digits }
                                              : x
                                          ),
                                        }));
                                      }}
                                      disabled={guardandoNotaCorte}
                                    />
                                    <button
                                      type="button"
                                      className={userPedidosStyles.qtyBtn}
                                      aria-label={`Aumentar cantidad de ${l.nombre_producto}`}
                                      disabled={guardandoNotaCorte}
                                      onClick={() =>
                                        setFormNotaCorte((prev) => ({
                                          ...prev,
                                          lineas: prev.lineas.map((x) =>
                                            Number(x.id_producto) === Number(l.id_producto)
                                              ? { ...x, cantidad: String(cantidad + 1) }
                                              : x
                                          ),
                                        }))
                                      }
                                    >
                                      <PlusIcon aria-hidden />
                                    </button>
                                  </div>
                                  <div style={{ flex: '1 1 160px', minWidth: 0 }}>
                                    <div style={{ fontWeight: 600, color: 'var(--color-text)' }}>
                                      {l.nombre_producto}
                                    </div>
                                    <div style={{ color: 'var(--color-text-light)', fontSize: 'var(--font-size-small)' }}>
                                      ${Number(l.precio_unitario || 0).toFixed(2)} c/u
                                    </div>
                                  </div>
                                  <div style={{ fontWeight: 700, color: 'var(--color-text)', minWidth: 72, textAlign: 'right' }}>
                                    ${subtotal.toFixed(2)}
                                  </div>
                                  <button
                                    type="button"
                                    className={userPedidosStyles.dangerButton}
                                    disabled={guardandoNotaCorte}
                                    onClick={async () => {
                                      const ok = await confirmar(
                                        `¿Quitar ${l.nombre_producto} de este pedido?`,
                                        {
                                          titulo: 'Quitar producto',
                                          confirmarTexto: 'Quitar',
                                          tono: 'peligro',
                                        }
                                      );
                                      if (!ok) return;
                                      setFormNotaCorte((prev) => ({
                                        ...prev,
                                        lineas: prev.lineas.filter(
                                          (x) => Number(x.id_producto) !== Number(l.id_producto)
                                        ),
                                      }));
                                    }}
                                  >
                                    <TrashIcon aria-hidden />
                                    Quitar
                                  </button>
                                </div>
                              );
                            })}
                          </div>
                        ) : (
                          <div style={{ color: 'var(--color-text-light)' }}>Sin productos</div>
                        )}
                      </div>
                      <div style={{ marginTop: 12 }}>
                        <button
                          type="button"
                          className={userPedidosStyles.primaryButton}
                          disabled={guardandoNotaCorte}
                          onClick={guardarNotaDesdeCorte}
                        >
                          {guardandoNotaCorte ? 'Guardando…' : 'Guardar corrección del pedido'}
                        </button>
                      </div>
                  </div>

                  <div style={{ marginTop: 14, display: 'flex', justifyContent: 'flex-end' }}>
                    <div style={{ fontWeight: 800, fontSize: 'var(--font-size-large)', color: 'var(--color-text)' }}>
                      Total: $
                      {(Number(formNotaCorte.id_pedido) === Number(modalDetallePedido.id_pedido)
                        ? formNotaCorte.lineas.reduce(
                            (sum, l) =>
                              sum +
                              (Number(l.precio_unitario) || 0) *
                                Math.max(1, parseInt(l.cantidad, 10) || 1),
                            0
                          ) + Number(modalDetallePedido.costo_envio || 0)
                        : Number(modalDetallePedido.total || 0)
                      ).toFixed(2)}
                    </div>
                  </div>
                </div>
              </div>
            )}
          </>
        )}

        <div style={{ marginTop: 26 }}>
          <h2 className={styles.sectionTitle} style={{ marginBottom: 12 }}>
            Historial de cortes
          </h2>

          {loadingHistorial ? (
            <div style={{ color: 'var(--color-text-light)' }}>Cargando…</div>
          ) : errorHistorial ? (
            <div style={{ padding: 12, background: '#fee2e2', color: '#dc2626', borderRadius: 8 }}>
              {errorHistorial}
            </div>
          ) : (
            <Table
              columns={columnsHistorial}
              data={historialCortes}
              rowKey="id_corte_caja"
              emptyMessage="Aún no hay cortes guardados"
            />
          )}
        </div>

        {modalCorteCaja && (
          <div
            className={userPedidosStyles.modalOverlayNested}
            role="presentation"
            onClick={() => setModalCorteCaja(null)}
          >
            <div
              className={userPedidosStyles.modalBoxEditor}
              role="dialog"
              aria-modal="true"
              onClick={(e) => e.stopPropagation()}
            >
              <div className={userPedidosStyles.modalEditorBack}>
                <button
                  type="button"
                  className={userPedidosStyles.catalogBackBtn}
                  onClick={() => setModalCorteCaja(null)}
                >
                  Volver
                </button>
              </div>

              <h2 className={userPedidosStyles.modalEditorTitle} style={{ marginTop: 0 }}>
                Corte del día ({modalCorteCaja.fecha})
              </h2>

              <div style={{ marginTop: 12, display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 12 }}>
                {resumenItemsFromResumen(modalCorteCaja?.resumen).map((c, idx) => (
                  <div
                    key={`mc-${c.label}-${idx}`}
                    title={c.hint || undefined}
                    style={{
                      background: 'var(--color-background)',
                      border:
                        c.label.startsWith('Neto') ? '2px solid var(--color-primary)' : '1px solid var(--color-border)',
                      borderRadius: 12,
                      padding: 14,
                    }}
                  >
                    <div style={{ color: 'var(--color-text-light)', fontWeight: 600, fontSize: 'var(--font-size-small)' }}>
                      {c.label}
                    </div>
                    <div style={{ color: 'var(--color-text)', fontWeight: 800, fontSize: 'var(--font-size-large)', marginTop: 8 }}>
                      {c.value}
                    </div>
                  </div>
                ))}
              </div>

              <h3 className={styles.sectionTitle} style={{ marginTop: 20, marginBottom: 8, fontSize: 'var(--font-size-large)' }}>
                Bebidas vendidas
              </h3>
              <p style={{ margin: '0 0 8px', color: 'var(--color-text-light)', fontSize: 'var(--font-size-small)' }}>
                Total: <strong>{Number(modalCorteCaja?.resumen?.total_unidades_bebidas ?? 0)}</strong> uds. (categoría Bebidas)
              </p>
              <div style={{ marginTop: 8 }}>
                <Table
                  columns={columnsPorBebida}
                  data={Array.isArray(modalCorteCaja.por_bebida) ? modalCorteCaja.por_bebida : []}
                  rowKey="id_producto"
                  emptyMessage="Sin bebidas en este corte"
                />
              </div>

              <h3 className={styles.sectionTitle} style={{ marginTop: 20, marginBottom: 8, fontSize: 'var(--font-size-large)' }}>
                Arroz Yakimeshi vendido
              </h3>
              <p style={{ margin: '0 0 8px', color: 'var(--color-text-light)', fontSize: 'var(--font-size-small)' }}>
                Total: <strong>{Number(modalCorteCaja?.resumen?.total_unidades_arroz_yakimeshi ?? 0)}</strong> uds.
              </p>
              <div style={{ marginTop: 8 }}>
                <Table
                  columns={columnsPorArrozYakimeshi}
                  data={Array.isArray(modalCorteCaja.por_arroz_yakimeshi) ? modalCorteCaja.por_arroz_yakimeshi : []}
                  rowKey="id_producto"
                  emptyMessage="Sin Arroz Yakimeshi en este corte"
                />
              </div>

              <h3 className={styles.sectionTitle} style={{ marginTop: 20, marginBottom: 8, fontSize: 'var(--font-size-large)' }}>
                Por repartidor (envíos)
              </h3>
              <div style={{ marginTop: 8 }}>
                <Table
                  columns={columnsPorRepartidor}
                  data={Array.isArray(modalCorteCaja.por_repartidor) ? modalCorteCaja.por_repartidor : []}
                  rowKey="id_colaborador_repartidor"
                  emptyMessage="Sin pedidos con envío en este corte"
                />
              </div>

              <div style={{ marginTop: 16 }}>
                <Table
                  columns={columnsPedidos}
                  data={modalCorteCaja.pedidos}
                  rowKey="id_pedido"
                  emptyMessage="Sin pedidos en este corte"
                />
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default Reportes;

