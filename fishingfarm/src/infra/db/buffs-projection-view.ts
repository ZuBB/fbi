// Every buff that applies to a player now. `player` is null for buffs that
// apply to everyone: weather and the two-day event, which `buffs_snapshot`
// stores under the empty player. The location is each player's latest one.
// Shared by the Drizzle schema and the migration repair that creates the view.
export const BUFFS_PROJECTION_VIEW_SQL = `
  WITH latest_location AS (
    SELECT player, buffs, started_at, status
    FROM (
      SELECT player, buffs, started_at, status,
        ROW_NUMBER() OVER (
          PARTITION BY player ORDER BY started_at DESC, id DESC
        ) AS position
      FROM scouted_spots_history
      WHERE status IN ('active', 'expired', 'left')
    )
    WHERE position = 1
  ),
  latest_weather AS (
    SELECT interval, details
    FROM weather_history
    ORDER BY interval DESC
    LIMIT 1
  )
  SELECT
    NULLIF(player, '') AS player,
    buff_source,
    buff_type,
    buff_operation,
    buff_value,
    NULL AS expires_at
  FROM buffs_snapshot
  WHERE buff_source NOT IN ('location', 'weather')
  UNION ALL
  SELECT
    player,
    'recipes:' || consumable_kind || ':' || recipe_id ||
      ':application-' || id || ':stack-' || stack_index AS buff_source,
    buff_type,
    'percent' AS buff_operation,
    buff_value,
    expires_at
  FROM cooked_consumables_history
  UNION ALL
  SELECT
    latest_location.player,
    'location' AS buff_source,
    json_extract(location_buff.value, '$.type') AS buff_type,
    'percent' AS buff_operation,
    CAST(json_extract(location_buff.value, '$.value') AS INTEGER) AS buff_value,
    strftime(
      '%Y-%m-%dT%H:%M:%fZ',
      latest_location.started_at,
      '+2 hours'
    ) AS expires_at
  FROM latest_location, json_each(latest_location.buffs) AS location_buff
  WHERE latest_location.status = 'active'
    AND json_extract(location_buff.value, '$.type')
      IN ('rareness', 'cooldown', 'money')
    AND json_type(location_buff.value, '$.value') IN ('integer', 'real')
  UNION ALL
  SELECT
    NULL AS player,
    'weather' AS buff_source,
    weather_buff.key AS buff_type,
    'percent' AS buff_operation,
    CAST(weather_buff.value AS INTEGER) AS buff_value,
    strftime(
      '%Y-%m-%dT%H:%M:%fZ',
      latest_weather.interval,
      '+1 hour'
    ) AS expires_at
  FROM latest_weather,
    json_each(
      CASE WHEN json_valid(latest_weather.details)
        THEN latest_weather.details ELSE '{}' END,
      '$.buffs'
    ) AS weather_buff
  WHERE weather_buff.key IN ('chance-to-catch', 'rareness', 'curse')
    AND weather_buff.type IN ('integer', 'real')
`;

// `buffs_snapshot` rows that apply to every player.
export const SHARED_BUFFS_PLAYER = '';
