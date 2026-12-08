/**
 * Constantes globales y recursos compartidos para la landing.
 */

const PLACEHOLDER_BASE = 'https://via.placeholder.com';

export const getPlaceholderImage = (
  width = 400,
  height = null,
  text = '',
  bgColor = 'cccccc',
  textColor = '666666'
) => {
  const h = height || width;
  const params = new URLSearchParams({
    size: `${width}x${h}`,
    bg: bgColor,
    text: text || `${width}x${h}`,
    fg: textColor,
  });
  return `${PLACEHOLDER_BASE}/${width}x${h}?${params.toString()}`;
};

export const PLACEHOLDERS = {
  PRODUCT: {
    SMALL: getPlaceholderImage(200, 200, 'Producto', 'f5f5f5', '333333'),
    MEDIUM: getPlaceholderImage(400, 400, 'Producto', 'f5f5f5', '333333'),
    LARGE: getPlaceholderImage(600, 600, 'Producto', 'f5f5f5', '333333'),
  },
  DISH: {
    SMALL: getPlaceholderImage(300, 300, 'Plato', 'e8e8e8', '333333'),
    MEDIUM: getPlaceholderImage(400, 400, 'Plato', 'e8e8e8', '333333'),
    LARGE: getPlaceholderImage(500, 500, 'Plato', 'e8e8e8', '333333'),
  },
  RESTAURANT: {
    SMALL: getPlaceholderImage(300, 200, 'Restaurante', '2d2d2d', 'ffffff'),
    MEDIUM: getPlaceholderImage(600, 400, 'Restaurante', '2d2d2d', 'ffffff'),
    LARGE: getPlaceholderImage(1200, 800, 'Restaurante', '2d2d2d', 'ffffff'),
  },
  HERO: {
    SMALL: getPlaceholderImage(800, 400, 'Hero', '1a1a1a', 'ffffff'),
    MEDIUM: getPlaceholderImage(1200, 600, 'Hero', '1a1a1a', 'ffffff'),
    LARGE: getPlaceholderImage(1920, 800, 'Hero', '1a1a1a', 'ffffff'),
  },
  MENU_ITEM: {
    SMALL: getPlaceholderImage(200, 200, 'Menú', 'f5f5f5', '333333'),
    MEDIUM: getPlaceholderImage(300, 300, 'Menú', 'f5f5f5', '333333'),
    LARGE: getPlaceholderImage(400, 400, 'Menú', 'f5f5f5', '333333'),
  },
  LOGO: {
    SMALL: getPlaceholderImage(50, 50, 'Logo', '000000', 'ffffff'),
    MEDIUM: getPlaceholderImage(100, 100, 'Logo', '000000', 'ffffff'),
    LARGE: getPlaceholderImage(200, 200, 'Logo', '000000', 'ffffff'),
  },
};

export const getPlaceholder = (type = 'PRODUCT', size = 'MEDIUM') => {
  return PLACEHOLDERS[type]?.[size] || PLACEHOLDERS.PRODUCT.MEDIUM;
};

export const APP_TEXT = {
  BRAND_NAME: 'Ikigai Sushi',
  SITE_NAME: 'Ikigai Sushi',
  DEFAULT_DESCRIPTION: 'Landing page del restaurante Ikigai Sushi',
};
