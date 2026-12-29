"use client";

import {
  ShoppingBasket,
  Utensils,
  Fuel,
  Plane,
  MapPin,
  Car,
  Home,
  Zap,
  Sofa,
  Gift,
  ShoppingBag,
  HeartPulse,
  Repeat,
  Film,
  GraduationCap,
  Sparkles,
  Tag,
  Briefcase,
  Laptop,
  Building2,
  Landmark,
  Coins,
  PlusCircle,
  Coffee,
  Smartphone,
  Dumbbell,
  PawPrint,
  Wrench,
  type LucideIcon,
} from "lucide-react";

export const ICON_MAP: Record<string, LucideIcon> = {
  "shopping-basket": ShoppingBasket,
  utensils: Utensils,
  fuel: Fuel,
  plane: Plane,
  "map-pin": MapPin,
  car: Car,
  home: Home,
  zap: Zap,
  sofa: Sofa,
  gift: Gift,
  "shopping-bag": ShoppingBag,
  "heart-pulse": HeartPulse,
  repeat: Repeat,
  film: Film,
  "graduation-cap": GraduationCap,
  sparkles: Sparkles,
  tag: Tag,
  briefcase: Briefcase,
  laptop: Laptop,
  "building-2": Building2,
  landmark: Landmark,
  coins: Coins,
  "plus-circle": PlusCircle,
  coffee: Coffee,
  smartphone: Smartphone,
  dumbbell: Dumbbell,
  "paw-print": PawPrint,
  wrench: Wrench,
};

export const ICON_OPTIONS = Object.keys(ICON_MAP);

export function CategoryIcon({
  name,
  className = "h-4 w-4",
  style,
}: {
  name: string;
  className?: string;
  style?: React.CSSProperties;
}) {
  const Icon = ICON_MAP[name] ?? Tag;
  return <Icon className={className} style={style} />;
}
