-- This preference only affects 58 and 80 mm rolls. Keep the previous layout for all businesses.
alter table public.pronto_sale_receipt_preferences
  add column thermal_layout text not null default 'standard'
  constraint pronto_receipt_thermal_layout_check check (thermal_layout in ('standard','retail'));
