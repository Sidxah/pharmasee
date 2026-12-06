import {
  AlertCircle, AlertTriangle, CalendarClock, CheckCircle2, CircleSlash, Clock, HelpCircle,
  RefreshCw, ShieldCheck, ShieldQuestion, ShieldX, Stethoscope, FileSignature, Wallet, type LucideIcon,
} from "lucide-react";
import type { InsuranceCoverage, PermissionVerdict, VerdictStatus } from "@/lib/contracts";
import type { UiKey } from "@/i18n/ui";

export interface BadgeMeta {
  key: UiKey;
  icon: LucideIcon;
  token: string; // CSS variable name
}

export const statusMeta: Record<VerdictStatus, BadgeMeta> = {
  due: { key: "status.due", icon: AlertCircle, token: "--status-due" },
  up_to_date: { key: "status.up_to_date", icon: CheckCircle2, token: "--status-ok" },
  booster_due: { key: "status.booster_due", icon: RefreshCw, token: "--status-booster" },
  catch_up_needed: { key: "status.catch_up_needed", icon: AlertTriangle, token: "--status-catchup" },
  information_missing: { key: "status.information_missing", icon: HelpCircle, token: "--status-missing" },
  not_indicated: { key: "status.not_indicated", icon: CircleSlash, token: "--status-not-indicated" },
  not_yet_due: { key: "status.not_yet_due", icon: CalendarClock, token: "--status-not-yet" },
};

export const permissionMeta: Record<PermissionVerdict, BadgeMeta> = {
  pharmacy_may_vaccinate: { key: "perm.pharmacy_may_vaccinate", icon: ShieldCheck, token: "--perm-allowed" },
  pharmacy_follow_up_only: { key: "perm.pharmacy_follow_up_only", icon: Clock, token: "--perm-followup" },
  doctor_needed: { key: "perm.doctor_needed", icon: Stethoscope, token: "--perm-doctor" },
  medical_order_needed: { key: "perm.medical_order_needed", icon: FileSignature, token: "--perm-order" },
  unknown: { key: "perm.unknown", icon: ShieldQuestion, token: "--status-missing" },
};

export const coverageMeta: Record<InsuranceCoverage["status"], BadgeMeta> = {
  covered: { key: "cov.covered", icon: Wallet, token: "--perm-allowed" },
  covered_with_medical_order: { key: "cov.covered_with_medical_order", icon: FileSignature, token: "--perm-order" },
  not_covered: { key: "cov.not_covered", icon: ShieldX, token: "--status-not-indicated" },
  unknown: { key: "cov.unknown", icon: HelpCircle, token: "--status-missing" },
};
