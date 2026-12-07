import { useEffect, useMemo, useRef, useState } from 'react';
import '../assets/css/homepage-scoped.css';
import PublicNav, { urlWhatsAppPedido } from '../components/PublicNav';
import { apiClient } from '../services/apiClient';
import { fetchCategorias } from '../services/categorias';
import { fetchProductos } from '../services/productos';

function esCategoriaExtras(nombre) {
  const normalizado = String(nombre ?? '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  return normalizado === 'extras' || normalizado === 'extra';
}

function urlImagenProducto(item) {
  if (!item?.id_producto) return '';
  if (!item.imagen_url && !item.imagen) return '';
  return `${apiClient.resolveApiBase()}/producto_imagen_publica.php?id=${item.id_producto}`;
}

export default function Menu() {
  const [filter, setFilter] = useState('todo');
  const [categorias, setCategorias] = useState([]);
  const [productos, setProductos] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [imagenRota, setImagenRota] = useState({});
  const [detalle, setDetalle] = useState(null);
  const [categoriasAbiertas, setCategoriasAbiertas] = useState(false);
  const cerrarDetalleRef = useRef(null);
  const filtrosRef = useRef(null);

  useEffect(() => {
    const cerrarSiSale = (event) => {
      if (!filtrosRef.current?.contains(event.target)) setCategoriasAbiertas(false);
    };
    const cerrarConEscape = (event) => {
      if (event.key === 'Escape') setCategoriasAbiertas(false);
    };
    document.addEventListener('click', cerrarSiSale);
    document.addEventListener('keydown', cerrarConEscape);
    return () => {
      document.removeEventListener('click', cerrarSiSale);
      document.removeEventListener('keydown', cerrarConEscape);
    };
  }, []);

  useEffect(() => {
    if (!detalle) return undefined;
    const onKey = (event) => {
      if (event.key === 'Escape') setDetalle(null);
    };
    const overflowPrevio = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    document.addEventListener('keydown', onKey);
    cerrarDetalleRef.current?.focus();
    return () => {
      document.body.style.overflow = overflowPrevio;
      document.removeEventListener('keydown', onKey);
    };
  }, [detalle]);

  useEffect(() => {
    const loadData = async () => {
      try {
        setLoading(true);
        setError('');
        const [cats, prods] = await Promise.all([
          fetchCategorias({ tipo: 'producto' }),
          fetchProductos(),
        ]);
        setCategorias(cats);
        // Solo productos activos
        setProductos(prods.filter((p) => Number(p.estatus) === 1));
      } catch (e) {
        setError(e?.message || 'Error al cargar el menú');
      } finally {
        setLoading(false);
      }
    };
    loadData();
  }, []);

  const categoriasConTodo = useMemo(() => {
    // Solo categorías de tipo "producto"
    const categoriasProducto = categorias.filter(
      (cat) =>
        (!cat.tipo_categoria || String(cat.tipo_categoria).toLowerCase() === 'producto') &&
        !esCategoriaExtras(cat.nombre)
    );
    // Normalizar estructura para que todas tengan `id` y `nombre`
    const categoriasMapeadas = categoriasProducto.map((cat) => ({
      id: String(cat.id_categoria),
      nombre: cat.nombre,
    }));
    return [{ id: 'todo', nombre: 'Todo' }, ...categoriasMapeadas];
  }, [categorias]);

  const categoriaActual =
    categoriasConTodo.find((cat) => cat.id === filter)?.nombre || 'Todo';

  const filteredItems = useMemo(
    () =>
      productos.filter(
        (item) => filter === 'todo' || String(item.id_categoria) === String(filter)
      ),
    [filter, productos]
  );

  const secciones = useMemo(() => {
    const categoriasProducto = categoriasConTodo.filter((cat) => cat.id !== 'todo');
    if (filter !== 'todo') {
      const actual = categoriasProducto.find((cat) => cat.id === filter);
      return [
        {
          id: filter,
          nombre: actual?.nombre || 'Platillos',
          items: filteredItems,
        },
      ];
    }
    return categoriasProducto
      .map((cat) => ({
        id: cat.id,
        nombre: cat.nombre,
        items: productos.filter((item) => String(item.id_categoria) === cat.id),
      }))
      .filter((cat) => cat.items.length > 0);
  }, [categoriasConTodo, filter, filteredItems, productos]);

  return (
    <div className="homepage-wrapper">
      <PublicNav />

      <main className="menu-main">
        <div className="menu-hero">
          <p className="menu-kicker">Carta Ikigai</p>
          <h1 className="menu-title">Menú</h1>
          <p className="menu-lead">
            Elige una categoría y busca el platillo de tu preferencia.
          </p>
        </div>

        {error && <p className="menu-status menu-status-error">{error}</p>}

        <div
          className="menu-filters"
          ref={filtrosRef}
          onClick={(event) => event.stopPropagation()}
        >
          <span className="menu-category" id="menu-categoria-label">
            Categoría
          </span>
          <div className={`menu-category-dropdown ${categoriasAbiertas ? 'is-open' : ''}`}>
            <button
              type="button"
              className="menu-category-toggle"
              aria-haspopup="listbox"
              aria-expanded={categoriasAbiertas}
              aria-label={`Categoría: ${categoriaActual}`}
              onClick={() => setCategoriasAbiertas((abierta) => !abierta)}
            >
              <span>{categoriaActual}</span>
              <span className="menu-category-chevron" aria-hidden="true" />
            </button>
            <ul
              className="menu-category-panel"
              role="listbox"
              aria-label="Categorías del menú"
              aria-hidden={!categoriasAbiertas}
              inert={categoriasAbiertas ? undefined : true}
            >
              {categoriasConTodo.map((cat) => (
                <li key={cat.id} role="presentation">
                  <button
                    type="button"
                    role="option"
                    aria-selected={filter === cat.id}
                    className={`menu-category-option ${filter === cat.id ? 'is-active' : ''}`}
                    onClick={() => {
                      setFilter(cat.id);
                      setCategoriasAbiertas(false);
                    }}
                  >
                    {cat.nombre}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </div>

        {loading ? (
          <p className="menu-status">Cargando la carta…</p>
        ) : secciones.length === 0 || secciones.every((s) => s.items.length === 0) ? (
          <p className="menu-status">No hay platillos disponibles en esta categoría.</p>
        ) : (
          secciones.map((seccion) => (
            <section key={seccion.id} className="menu-section" aria-labelledby={`menu-cat-${seccion.id}`}>
              <h2 id={`menu-cat-${seccion.id}`} className="menu-section-title">
                {seccion.nombre}
              </h2>
              <div className="menu-gallery">
                {seccion.items.map((item) => {
                  const foto = urlImagenProducto(item);
                  const mostrarFoto = Boolean(foto) && !imagenRota[item.id_producto];
                  return (
                    <button
                      key={item.id_producto}
                      type="button"
                      className="menu-card"
                      onClick={() => setDetalle(item)}
                      aria-label={`Ver ${item.nombre}`}
                    >
                      <span className="menu-card-photo">
                        {mostrarFoto ? (
                          <img
                            src={foto}
                            alt=""
                            onError={() =>
                              setImagenRota((prev) => ({ ...prev, [item.id_producto]: true }))
                            }
                          />
                        ) : (
                          <span className="menu-card-fallback" aria-hidden="true">
                            {String(item.nombre || '?').trim().charAt(0).toUpperCase()}
                          </span>
                        )}
                      </span>
                      <span className="menu-card-name">{item.nombre}</span>
                    </button>
                  );
                })}
              </div>
            </section>
          ))
        )}

        {detalle ? (
          <div
            className="menu-detail-backdrop"
            onClick={(event) => {
              if (event.target === event.currentTarget) setDetalle(null);
            }}
          >
            <article
              className="menu-detail"
              role="dialog"
              aria-modal="true"
              aria-labelledby="menu-detalle-titulo"
            >
              <button
                ref={cerrarDetalleRef}
                type="button"
                className="menu-detail-close"
                onClick={() => setDetalle(null)}
              >
                Cerrar
              </button>
              {urlImagenProducto(detalle) && !imagenRota[detalle.id_producto] ? (
                <img
                  className="menu-detail-photo"
                  src={urlImagenProducto(detalle)}
                  alt={detalle.nombre}
                  onError={() =>
                    setImagenRota((prev) => ({ ...prev, [detalle.id_producto]: true }))
                  }
                />
              ) : (
                <div className="menu-detail-fallback" aria-hidden="true">
                  {String(detalle.nombre || '?').trim().charAt(0).toUpperCase()}
                </div>
              )}
              <div className="menu-detail-body">
                {detalle.categoria_nombre ? (
                  <p className="menu-detail-kicker">{detalle.categoria_nombre}</p>
                ) : null}
                <h2 id="menu-detalle-titulo">{detalle.nombre}</h2>
                <p className="menu-detail-price">${Number(detalle.precio).toFixed(2)}</p>
                <p className="menu-detail-desc">
                  {detalle.descripcion && String(detalle.descripcion).trim() !== ''
                    ? detalle.descripcion
                    : 'Este platillo no tiene descripción todavía.'}
                </p>
              </div>
            </article>
          </div>
        ) : null}

        <div className="menu-cta">
          <p className="menu-cta-text">¿Listo para pedir? Visítanos o ordena ya.</p>
          <a
            className="menu-cta-button"
            href={urlWhatsAppPedido()}
            target="_blank"
            rel="noopener noreferrer"
          >
            Ordena ya
          </a>
        </div>
      </main>
    </div>
  );
}

