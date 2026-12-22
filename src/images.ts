import type { PublicService } from './public/catalogue';

// Homepage photography is stored locally so the public site does not depend on third-party image URLs.
// The first three images are the supplied project photographs; the service images are original assets
// created for this MGT design and can be replaced by owner-approved photography later.
const photo = (name: string, alt: string) => ({ src: `/images/photo-${name}.jpg`, alt });
export const homeImages = {
  handover: photo('handover', 'MGT team member handing packaged laundry to customers'),
  washing: { src: '/images/service-folded-towels.webp', alt: 'Freshly folded white and blue towels ready for collection' },
  bedding: { src: '/images/service-ironing.webp', alt: 'Professional ironing and garment finishing' },
  boda: { src: '/images/service-boda-delivery.webp', alt: 'Motorcycle courier carrying a laundry delivery bag' },
  office: { src: '/images/service-office-cleaning.webp', alt: 'Professional cleaner working in a modern office' },
};

export function servicePhoto(service: Pick<PublicService, 'name' | 'code' | 'category_code' | 'service_family'>) {
  const key = `${service.name} ${service.code} ${service.category_code}`.toLowerCase();
  if (/delivery|collection|pickup|pick-up|courier/.test(key)) return '/images/service-boda-delivery.webp';
  if (/office|commercial|workplace|business clean/.test(key)) return '/images/service-office-cleaning.webp';
  if (/residential|home clean|house clean|deep clean|move.?in|move.?out/.test(key)) return '/images/service-residential-cleaning.webp';
  if (/dry clean|garment care|suit/.test(key)) return '/images/service-dry-cleaning.webp';
  if (/iron|press/.test(key)) return '/images/service-ironing.webp';
  if (service.service_family === 'cleaning') return '/images/service-residential-cleaning.webp';
  return '/images/service-folded-towels.webp';
}
