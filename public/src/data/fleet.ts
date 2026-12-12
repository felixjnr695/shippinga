import {media} from '../config/media';
export type FleetCategory = 'Air' | 'Ocean' | 'Road' | 'Support';
export const fleet = [
  {name:'Air Freight',category:'Air',power:'Time-sensitive',use:'Urgent cargo',description:'Air movement for cargo that needs speed, careful handling and coordinated onward connections.',image:media.modes.air,imageSmall:media.modes.airSmall},
  {name:'Ocean Freight',category:'Ocean',power:'Planned',use:'Cost-aware movement',description:'Sea transport for planned shipments, coordinated around documentation and inland connections.',image:media.modes.ocean,imageSmall:media.modes.oceanSmall},
  {name:'Road Transport',category:'Road',power:'Connected',use:'Ground movement',description:'Ground legs connecting collections, ports, airports, warehouses and destinations.',image:media.modes.road,imageSmall:media.modes.roadSmall},
  {name:'Customs Coordination',category:'Support',power:'Documents',use:'Border readiness',description:'Document and process coordination to help cross-border shipments move with fewer surprises.',image:media.modes.customs,imageSmall:media.modes.customsSmall},
  {name:'Warehousing',category:'Support',power:'Storage',use:'Handling & handover',description:'Storage and handling connected to the wider journey and onward distribution.',image:media.modes.warehouse,imageSmall:media.modes.warehouseSmall},
  {name:'Distribution',category:'Support',power:'Onward',use:'Final connection',description:'Onward movement planned around the shipment, destination and delivery requirements.',image:media.modes.distribution,imageSmall:media.modes.distributionSmall},
] as const;
