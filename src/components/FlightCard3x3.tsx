// src/components/FlightCard3x3.tsx

import React from "react";
import AIRCRAFT_TYPES from "../assets/aircraftTypes";
import STATUS_COLOUR_CODES from "../assets/statusColourCodes";
import STATUS_LABEL_TRANSLATIONS from "../assets/statusLabelTranslations";
import { AIRLINE_LOGOS } from "../assets";
import { buildAirport3x3Override } from "../utils/airportStatus";

type Report = { code: string; message: string; context?: any };

function report(onReport: ((r: Report) => void) | undefined, r: Report): string {
  try {
    onReport?.(r);
  } catch {}
  // eslint-disable-next-line no-console
  console.error(`FlightCard3x3[${r.code}]: ${r.message}`, r.context ?? "");
  return `⚠ ${r.code}`;
}

function isReportToken(v: any) {
  return typeof v === "string" && v.startsWith("⚠ ");
}

function toNonEmptyString(v: any) {
  const s = String(v ?? "").trim();
  return s ? s : "";
}

/**
 * RN parity:
 * - RN displays time-only even if API gives datetime.
 * - We extract HH:MM from common formats.
 * - If no HH:MM found, return "".
 */
function extractTimeHHMM(v: any) {
  const s = toNonEmptyString(v);
  if (!s) return "";

  const m = s.match(/\b([01]\d|2[0-3]):[0-5]\d\b/);
  return m ? m[0] : "";
}

/**
 * Helper to determine if arrival day is next day.
 */
function isArrivalNextDay(stdLocal: any, staLocal: any) {
  const dep = toNonEmptyString(stdLocal);
  const arr = toNonEmptyString(staLocal);

  if (!dep || !arr) return false;

  const depDate = new Date(dep);
  const arrDate = new Date(arr);

  if (Number.isNaN(depDate.getTime()) || Number.isNaN(arrDate.getTime())) return false;

  const depY = depDate.getFullYear();
  const depM = depDate.getMonth();
  const depD = depDate.getDate();

  const arrY = arrDate.getFullYear();
  const arrM = arrDate.getMonth();
  const arrD = arrDate.getDate();

  return (
    arrDate.getTime() > depDate.getTime() &&
    (arrY !== depY || arrM !== depM || arrD !== depD)
  );
}

function buildDisplayFlightNo(airline_iata: any, flight_number: any) {
  const a = toNonEmptyString(airline_iata).toUpperCase();
  const n = toNonEmptyString(flight_number);
  return `${a}${n}`;
}

function resolveAirlineLogo({
  logoSource,
  airline_iata,
  displayFlightNo,
  onReport,
}: {
  logoSource?: string | null;
  airline_iata?: any;
  displayFlightNo?: string;
  onReport?: (r: Report) => void;
}) {
  if (logoSource) return logoSource;

  const a = String(airline_iata || "").toUpperCase();

  if (a === "KLM" || a === "KL")
    return (AIRLINE_LOGOS as any).KLM || report(onReport, { code: "E_LOGO_KLM", message: "AIRLINE_LOGOS.KLM missing" });

  if (a === "TRANSAVIA" || a === "HV")
    return (AIRLINE_LOGOS as any).TRANSAVIA ||
      report(onReport, { code: "E_LOGO_HV", message: "AIRLINE_LOGOS.TRANSAVIA missing" });

  if (a === "DELTA" || a === "DL")
    return (AIRLINE_LOGOS as any).DELTA || report(onReport, { code: "E_LOGO_DL", message: "AIRLINE_LOGOS.DELTA missing" });

  const prefix = String(displayFlightNo || "").slice(0, 2).toUpperCase();
  if (prefix === "KL") return (AIRLINE_LOGOS as any).KLM || report(onReport, { code: "E_LOGO_KL_PREFIX", message: "AIRLINE_LOGOS.KLM missing (prefix KL)" });
  if (prefix === "HV") return (AIRLINE_LOGOS as any).TRANSAVIA || report(onReport, { code: "E_LOGO_HV_PREFIX", message: "AIRLINE_LOGOS.TRANSAVIA missing (prefix HV)" });
  if (prefix === "DL") return (AIRLINE_LOGOS as any).DELTA || report(onReport, { code: "E_LOGO_DL_PREFIX", message: "AIRLINE_LOGOS.DELTA missing (prefix DL)" });

  return report(onReport, {
    code: "E_LOGO_UNRESOLVED",
    message: "Cannot resolve airline logo (need airline_iata or known flight prefix)",
    context: { airline_iata, displayFlightNo },
  });
}

function statusKeyFromApi(raw: any, onReport?: (r: Report) => void) {
  const key = toNonEmptyString(raw);
  if (!key) return report(onReport, { code: "E_STATUS_MISSING", message: "Missing flight.op_status" });
  return key;
}

function statusColourFromKey(statusKey: string, onReport?: (r: Report) => void) {
  const v = (STATUS_COLOUR_CODES as any)[statusKey];
  if (!v) return report(onReport, { code: "E_STATUS_COLOUR_UNMAPPED", message: `STATUS_COLOUR_CODES missing "${statusKey}"`, context: { statusKey } });
  return v;
}

function statusLabelFromKey(statusKey: string, onReport?: (r: Report) => void) {
  const v = (STATUS_LABEL_TRANSLATIONS as any)[statusKey];
  if (!v) return report(onReport, { code: "E_STATUS_LABEL_UNMAPPED", message: `STATUS_LABEL_TRANSLATIONS missing "${statusKey}"`, context: { statusKey } });
  return v;
}

function aircraftDisplayFromTypecode(ac_typecode: any) {
  const key = toNonEmptyString(ac_typecode);
  if (!key) return "N/A";
  const mapped = (AIRCRAFT_TYPES as any)[key];
  return mapped ? String(mapped) : "N/A";
}

export default function FlightCard3x3({
  flight,
  headerLeftLabel,
  headerDate,
  showHeader = true,

  headerRightContent,

  footerRightContent,

  visibleRows = 3,

  onReport,
}: {
  flight: any;
  headerLeftLabel?: string;
  headerDate?: string;
  showHeader?: boolean;
  headerRightContent?: React.ReactNode;
  footerRightContent?: React.ReactNode;
  visibleRows?: 2 | 3;
  onReport?: (r: Report) => void;
}) {
  const f = flight || {};

  // Additive airport overlay from backend.
  // No frontend matching. The backend decides whether an overlay belongs to this row.
  const airportOverlay = f.airport_overlay || null;

  // Airport-controlled 3x3 override from locked operational rules.
  // - KL/HV AMS departures today/tomorrow UTC use Schiphol status/gate.
  // - HV departures from other fed airports today/tomorrow UTC use airport_overlay_dep.
  // - Day 3 onwards remains unchanged.
  const airport3x3Override = buildAirport3x3Override(f);

  const depCode = toNonEmptyString(f.dep_airport);
  const arrCode = toNonEmptyString(f.arr_airport);

  const depAirport = depCode.toUpperCase();
  const arrAirport = arrCode.toUpperCase();

// =================================================================================
// 3x3 CARD STATUS RULE - LOCKED
// =================================================================================
// Base rule:
// - FlightCard3x3 uses canonical airline/carded fields unless an explicit locked
//   airport-controlled override applies.
//
// AIRPORT-CONTROLLED TODAY/TOMORROW DEPARTURE OVERRIDE - LOCKED:
// - Applies only when std_utc is UTC today or UTC tomorrow.
// - KL/HV AMS departures: status/gate controlled by Schiphol public state/gate.
// - HV departures from other fed airports: status/gate controlled by airport_overlay_dep.
// - AENA_OFFICIAL status is source-scoped and mapped by airportStatus.ts.
// - Missing airport status -> Unknown.
// - Missing airport gate -> N/A.
// - Arrival overlays must not control departure 3x3 status/gate.
//
// KLM OUTSTATIONS - LOCKED:
// - KLM flights not departing AMS remain unchanged.
//
// Do NOT derive the 3x3 status from:
// - check-in status
// - gate status
// - estimated/actual times
// - boarding_status_text
// - raw colour/style fields
// =================================================================================

const useAirportStatusOverride = Boolean(airport3x3Override);

const opStatusKey = useAirportStatusOverride ? "" : statusKeyFromApi(f.op_status, onReport);
const opColour = useAirportStatusOverride ? "" : statusColourFromKey(opStatusKey, onReport);
const opLabel = useAirportStatusOverride ? "" : statusLabelFromKey(opStatusKey, onReport);

const displayStatusLabel = useAirportStatusOverride
  ? airport3x3Override?.statusLabel || "Unknown"
  : opLabel;

// Neutral colour for airport-feed status overrides.
// Do not map provider labels like "Departed", "Boarding", "In flight", or "Unknown"
// through canonical status colour tables.
const airportOverrideStatusColor = "rgba(120,120,120,0.85)";

const displayStatusLower = String(displayStatusLabel || "").toLowerCase();

const isCancelled = useAirportStatusOverride
  ? displayStatusLower === "cancelled" || displayStatusLower === "canceled"
  : opStatusKey === "CANCELLED";

// Cancelled must always use the app-level cancelled treatment,
// regardless of whether the status came from KLM API, Schiphol, AENA, RTM/EIN,
// or any other airport-controlled override.
const cancelledBorderColor = "rgba(220,38,38,0.6)";
const cancelledTextColor = "rgba(220,38,38,0.85)";

const statusBorderColor = isCancelled
  ? cancelledBorderColor
  : useAirportStatusOverride
    ? airportOverrideStatusColor
    : isReportToken(opColour)
      ? cancelledBorderColor
      : (opColour as string);

const statusTextColor = isCancelled
  ? cancelledTextColor
  : useAirportStatusOverride
    ? airportOverrideStatusColor
    : isReportToken(opColour)
      ? cancelledTextColor
      : (opColour as string);

  const displayFlightNo = (() => {
    const a = toNonEmptyString(f.airline_iata);
    const n = toNonEmptyString(f.flight_number);
    if (!a || !n) {
      return report(onReport, {
        code: "E_FLIGHTNO_MISSING",
        message: "Missing flight.airline_iata or flight.flight_number",
        context: { airline_iata: f.airline_iata, flight_number: f.flight_number },
      });
    }
    return buildDisplayFlightNo(a, n);
  })();

  const logo = resolveAirlineLogo({
    logoSource: f.logoSource,
    airline_iata: f.airline_iata,
    displayFlightNo: isReportToken(displayFlightNo) ? "" : String(displayFlightNo),
    onReport,
  });

  const depTimeHHMM = extractTimeHHMM(f.std_local);
  const arrTimeHHMM = extractTimeHHMM(f.sta_local);
  const arrIsNextDay = isArrivalNextDay(f.std_local, f.sta_local);

  const depTimeDisplay =
    depTimeHHMM ||
    report(onReport, {
      code: "E_DEP_TIME_MISSING",
      message: "Missing/invalid flight.std_local (no HH:MM found)",
      context: { std_local: f.std_local },
    });

  const arrTimeDisplay =
    arrTimeHHMM ||
    report(onReport, {
      code: "E_ARR_TIME_MISSING",
      message: "Missing/invalid flight.sta_local (no HH:MM found)",
      context: { sta_local: f.sta_local },
    });

  // Optional display fields.
  //
  // Airport-controlled gate authority:
  // - For KL/HV AMS departures today/tomorrow UTC, gate comes from Schiphol.
  // - For HV fed outstation departures today/tomorrow UTC, gate comes from airport_overlay_dep.
  // - Missing airport gate -> N/A.
  //
  // Existing Schiphol gate authority remains otherwise unchanged:
  // - For AMS departures, prefer Schiphol gate.
  // - Else canonical dep_gate.
  // - Else airport_overlay.gate.
  const schipholGate = toNonEmptyString(f?.schiphol?.gate);
  const gateDisplay =
    (useAirportStatusOverride ? airport3x3Override?.gateDisplay || "N/A" : "") ||
    (depAirport === "AMS" ? schipholGate : "") ||
    toNonEmptyString(f.dep_gate) ||
    toNonEmptyString(airportOverlay?.gate) ||
    "N/A";

  const effectiveAircraftTypeCode =
    toNonEmptyString(f.ac_typecode) ||
    toNonEmptyString(airportOverlay?.ac_icao_type) ||
    toNonEmptyString(airportOverlay?.ac_iata_type) ||
    toNonEmptyString(airportOverlay?.ac_code);

  const mappedAircraftType = aircraftDisplayFromTypecode(effectiveAircraftTypeCode);

  const typeDisplay =
    mappedAircraftType !== "N/A"
      ? mappedAircraftType
      : toNonEmptyString(airportOverlay?.ac_typename) || "N/A";

  const regDisplay =
    toNonEmptyString(f.ac_reg) ||
    toNonEmptyString(airportOverlay?.ac_reg) ||
    "N/A";

  return (
    <div className="flightCard">
      {showHeader && (headerLeftLabel || headerDate || headerRightContent) ? (
        <div className="flightCard-headerRow">
          <div className="flightCard-headerColLeft">
            {headerLeftLabel ? <div className="flightCard-headerTitle">{headerLeftLabel}</div> : null}
          </div>

          <div className="flightCard-headerColCenter">
            {headerDate ? <div className="flightCard-headerDate">{headerDate}</div> : null}
          </div>

          <div className="flightCard-headerColRight">
            {headerRightContent ? <div className="flightCard-headerRight">{headerRightContent}</div> : null}
          </div>
        </div>
      ) : null}

      <div className="flightCard-grid">
        <div className="flightCard-row">
          <div className="flightCard-cell">
            <div className="flightCard-logoFlightRow">
              {logo && !isReportToken(logo) ? (
                <img className="flightCard-airlineLogo" src={logo} alt="Airline" />
              ) : (
                <div className="flightCard-errorBox">{String(logo || "⚠ E_LOGO")}</div>
              )}
              <div className="flightCard-flightNo">{isReportToken(displayFlightNo) ? "" : String(displayFlightNo)}</div>
            </div>
          </div>

          <div className="flightCard-cell flightCard-centerCell">
            <div className="flightCard-route">
              {String(depCode || "")} → {String(arrCode || "")}
            </div>
          </div>

          <div className="flightCard-cell flightCard-rightCell">
            <div className="flightCard-statusPill" style={{ borderColor: statusBorderColor }}>
              <div className="flightCard-status" style={{ color: statusTextColor }}>
                {String(displayStatusLabel)}
              </div>
            </div>
          </div>
        </div>

        <div className="flightCard-row flightCard-rowSpaced">
          <div className="flightCard-cell">
            <div className="flightCard-timeRow">
              <div className="flightCard-arrow" style={{ backgroundColor: statusTextColor }} aria-hidden="true">
                ↗
              </div>
              <div className={`flightCard-time ${isCancelled ? "flightCard-timeCancelled" : ""}`}>
                {String(depTimeDisplay)} LT
              </div>
            </div>
          </div>

          <div className="flightCard-cell flightCard-centerCell">
            <div className="flightCard-timeRow">
              <div className="flightCard-arrow" style={{ backgroundColor: statusTextColor }} aria-hidden="true">
                ↘
              </div>
              <div className={`flightCard-time ${isCancelled ? "flightCard-timeCancelled" : ""}`}>
                {String(arrTimeDisplay)} LT{arrIsNextDay ? <sup className="flightCard-nextDay">+1</sup> : null}
              </div>
            </div>
          </div>

          <div className="flightCard-cell flightCard-rightCell">
            <div className="flightCard-meta">{footerRightContent ?? null}</div>
          </div>
        </div>

        {visibleRows === 3 ? (
          <div className="flightCard-row flightCard-rowFooter">
            <div className="flightCard-cell">
              <div className="flightCard-footer">Type: {String(typeDisplay)}</div>
            </div>

            <div className="flightCard-cell">
              <div className="flightCard-footer">Reg: {String(regDisplay)}</div>
            </div>

            <div className="flightCard-cell flightCard-rightCell">
              <div className="flightCard-footer">Gate: {String(gateDisplay)}</div>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
