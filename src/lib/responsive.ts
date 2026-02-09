// lib/responsive.ts - Responsive utility functions

export function isMobile(): boolean {
  return window.innerWidth < 768;
}

export function isTablet(): boolean {
  return window.innerWidth >= 768 && window.innerWidth < 1024;
}

export function isDesktop(): boolean {
  return window.innerWidth >= 1024;
}

export function getGridColumns(mobile: number, tablet: number, desktop: number): string {
  if (isMobile()) return `repeat(${mobile}, 1fr)`;
  if (isTablet()) return `repeat(${tablet}, 1fr)`;
  return `repeat(${desktop}, 1fr)`;
}

export function getPadding(mobile: string, desktop: string): string {
  return isMobile() ? mobile : desktop;
}

export function getFontSize(mobile: string, desktop: string): string {
  return isMobile() ? mobile : desktop;
}

export function getResponsiveStyle(mobileStyle: React.CSSProperties, desktopStyle: React.CSSProperties): React.CSSProperties {
  return isMobile() ? mobileStyle : desktopStyle;
}
