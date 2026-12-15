import { useCallback, useEffect, useState } from "react";
import { Alert, StyleSheet, Text, View } from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { Camera, Map, Marker, UserLocation } from "@maplibre/maplibre-react-native";

import type { RootStackParamList } from "../../App";
import { getLocationChallenges, getLocations } from "../api/client";
import type { LocationMarker } from "../api/types";
import { ActionButton } from "../components/ActionButton";
import { ErrorState, LoadingState } from "../components/AsyncState";
import { useProximity } from "../location/useProximity";
import { colors } from "../theme";
import { useAuth } from "../auth/AuthContext";
import { localizedText } from "../i18n";

type Props = NativeStackScreenProps<RootStackParamList, "Map">;
const TIMISOARA_CENTER = [21.2300, 45.7581] as [number, number];
const MAP_STYLE = "https://basemaps.cartocdn.com/gl/positron-gl-style/style.json";
const GUEST_CHALLENGE_ID = "union-square-gate";

export function MapScreen({ navigation }: Props) {
  const { guestId, language } = useAuth();
  const text = (english: string, romanian: string) =>
    localizedText(language, english, romanian);
  const [locations, setLocations] = useState<LocationMarker[]>([]);
  const [selectedLocation, setSelectedLocation] = useState<LocationMarker | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [progressError, setProgressError] = useState<string | null>(null);
  const [completedLocationIds, setCompletedLocationIds] = useState<Set<string>>(new Set());
  const [mapError, setMapError] = useState(false);
  const [loading, setLoading] = useState(true);
  const proximity = useProximity(selectedLocation);
  const guestLocked = Boolean(guestId && selectedLocation?.challengeId !== GUEST_CHALLENGE_ID);

  useEffect(() => {
    navigation.setOptions({ title: text("Explore Timișoara", "Explorează Timișoara") });
  }, [language, navigation]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const loadedLocations = await getLocations();
      setLocations(loadedLocations);
      setSelectedLocation(loadedLocations[0] ?? null);

      try {
        const challengeSets = await Promise.all(
          loadedLocations.map((location) => getLocationChallenges(location.id)),
        );
        setCompletedLocationIds(
          new Set(
            challengeSets
              .filter((challengeSet) => challengeSet.completed)
              .map((challengeSet) => challengeSet.locationId),
          ),
        );
        setProgressError(null);
      } catch (progressRequestError) {
        setCompletedLocationIds(new Set());
        setProgressError(
          progressRequestError instanceof Error
            ? progressRequestError.message
            : text("Could not load place progress.", "Progresul locurilor nu a putut fi încărcat."),
        );
      }
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : text("Could not load locations.", "Locațiile nu au putut fi încărcate."));
    } finally {
      setLoading(false);
    }
  }, [language]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  if (loading) return <LoadingState label={text("Finding stories...", "Se caută povești...")} />;
  if (error) return <ErrorState message={error} onRetry={() => void load()} />;

  return (
    <View style={styles.container}>
      <Map
        style={styles.map}
        mapStyle={MAP_STYLE}
        onDidFailLoadingMap={() => setMapError(true)}
        onDidFinishLoadingMap={() => setMapError(false)}
      >
        <Camera
          initialViewState={{ center: TIMISOARA_CENTER, zoom: 13 }}
        />
        <UserLocation accuracy animated />
        {locations.map((location) => {
          const completed = completedLocationIds.has(location.id);
          const locked =
            Boolean(guestId && location.challengeId !== GUEST_CHALLENGE_ID) ||
            !proximity.isLocationNearby(location);
          const markerStyle = completed
            ? styles.completedMarker
            : locked
              ? styles.lockedMarker
              : styles.unlockedMarker;
          const markerLabel = completed
            ? text("Completed", "Completat")
            : locked
              ? text("Locked", "Blocat")
              : text("Unlocked", "Deblocat");

          return (
            <Marker
              key={location.id}
              id={location.id}
              lngLat={[location.longitude, location.latitude]}
              onPress={() => setSelectedLocation(location)}
            >
              <View
                accessibilityLabel={`${location.name}: ${markerLabel}`}
                accessibilityRole="button"
                style={[styles.marker, markerStyle]}
              >
                <Text style={completed ? styles.completedMarkerText : styles.markerText}>
                  {completed ? "✓" : locked ? "🔒" : "📍"}
                </Text>
              </View>
            </Marker>
          );
        })}
      </Map>

      <View pointerEvents="none" style={styles.legend}>
        <Text style={styles.legendTitle}>{text("MAP LEGEND", "LEGENDĂ HARTĂ")}</Text>
        <View style={styles.legendRow}>
          <View style={[styles.legendDot, styles.lockedDot]} />
          <Text style={styles.legendText}>{text("Locked", "Blocat")}</Text>
        </View>
        <View style={styles.legendRow}>
          <View style={[styles.legendDot, styles.unlockedDot]} />
          <Text style={styles.legendText}>{text("Unlocked", "Deblocat")}</Text>
        </View>
        <View style={styles.legendRow}>
          <View style={[styles.legendDot, styles.completedDot]} />
          <Text style={styles.legendText}>{text("Completed", "Completat")}</Text>
        </View>
      </View>

      <View style={styles.panel}>
        {mapError ? (
          <Text style={styles.notice}>{text("Map tiles could not load. Check your internet connection.", "Harta nu s-a putut încărca. Verifică conexiunea la internet.")}</Text>
        ) : null}
        {progressError ? (
          <Text style={styles.notice}>
            {text("Place progress could not be loaded: ", "Progresul locurilor nu a putut fi încărcat: ")}
            {progressError}
          </Text>
        ) : null}
        <Text style={styles.eyebrow}>{text("📜  YOUR NEXT CLUE", "📜  URMĂTORUL INDICIU")}</Text>
        <Text style={styles.name}>{selectedLocation?.name ?? text("Choose a map pin", "Alege un reper pe hartă")}</Text>
        <Text style={styles.description}>{selectedLocation?.description}</Text>
        {proximity.error ? <Text style={styles.notice}>{proximity.error}</Text> : null}
        {selectedLocation && proximity.distance !== null ? (
          <Text style={styles.distance}>
            {proximity.distance < 1000
              ? `${Math.round(proximity.distance)} ${text("m away", "m distanță")}`
              : `${(proximity.distance / 1000).toFixed(1)} ${text("km away", "km distanță")}`}
          </Text>
        ) : (
          <Text style={styles.notice}>{text("Allow location access to check proximity.", "Permite accesul la locație pentru a verifica distanța.")}</Text>
        )}
        <ActionButton
          disabled={!selectedLocation}
          label={
            guestLocked
              ? text("Create an account to unlock this story", "Creează un cont pentru a debloca această poveste")
              : proximity.isNearby
                ? text("Solve the challenge ✨", "Rezolvă provocarea ✨")
                : text("Get closer to unlock", "Apropie-te pentru a debloca")
          }
          onPress={() => {
            if (!selectedLocation) return;
            if (guestLocked) {
              navigation.navigate("Login");
              return;
            }
            if (proximity.isNearby) {
              navigation.navigate("Challenge", {
                locationId: selectedLocation.id,
                locationName: selectedLocation.name,
              });
            } else {
              Alert.alert(
                text("Not quite there yet!", "Încă nu ești suficient de aproape!"),
                proximity.distance === null
                  ? text("We’re waiting for your location. Check that location access is enabled.", "Așteptăm locația ta. Verifică dacă accesul la locație este activat.")
                  : text(
                      `To try this in the Android emulator, open Extended Controls (⋮) → Location, enter ${selectedLocation.latitude}, ${selectedLocation.longitude}, then choose Set location.`,
                      `Pentru a încerca în emulatorul Android, deschide Extended Controls (⋮) → Location, introdu ${selectedLocation.latitude}, ${selectedLocation.longitude}, apoi alege Set location.`,
                    ),
              );
            }
          }}
        />
        {guestLocked ? (
          <Text style={styles.notice}>{text("Guest stories are limited to Piața Unirii.", "Oaspeții pot explora doar povestea din Piața Unirii.")}</Text>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { backgroundColor: colors.paper, flex: 1 },
  map: { flex: 1 },
  legend: {
    backgroundColor: colors.white,
    borderColor: colors.border,
    borderRadius: 14,
    borderWidth: 1,
    left: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
    position: "absolute",
    top: 14,
    zIndex: 1,
  },
  legendTitle: { color: colors.pinkDark, fontSize: 10, fontWeight: "900", letterSpacing: 0.8, marginBottom: 5 },
  legendRow: { alignItems: "center", flexDirection: "row", marginTop: 3 },
  legendDot: { borderRadius: 6, height: 12, marginRight: 7, width: 12 },
  lockedDot: { backgroundColor: colors.border, borderColor: colors.muted, borderWidth: 1 },
  unlockedDot: { backgroundColor: colors.pink },
  completedDot: { backgroundColor: colors.mint, borderColor: "#4F9B7C", borderWidth: 1 },
  legendText: { color: colors.ink, fontSize: 11, fontWeight: "700" },
  marker: {
    alignItems: "center",
    backgroundColor: colors.white,
    borderColor: colors.pink,
    borderRadius: 22,
    borderWidth: 2,
    elevation: 3,
    height: 46,
    justifyContent: "center",
    width: 46,
  },
  lockedMarker: { backgroundColor: colors.paper, borderColor: colors.muted },
  unlockedMarker: { backgroundColor: colors.white, borderColor: colors.pink },
  completedMarker: { backgroundColor: colors.mint, borderColor: "#4F9B7C" },
  markerText: { fontSize: 23 },
  completedMarkerText: { color: "#267354", fontSize: 24, fontWeight: "900" },
  panel: {
    backgroundColor: colors.paper,
    borderColor: colors.border,
    borderTopWidth: 1,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 22,
  },
  eyebrow: { color: colors.pinkDark, fontSize: 11, fontWeight: "800", letterSpacing: 1 },
  name: { color: colors.ink, fontSize: 24, fontWeight: "800", marginTop: 6 },
  description: { color: colors.muted, fontSize: 14, lineHeight: 20, marginTop: 4 },
  distance: { color: colors.ink, fontSize: 15, fontWeight: "700", marginTop: 12 },
  notice: { color: colors.pinkDark, fontSize: 14, lineHeight: 20, marginTop: 12 },
});
