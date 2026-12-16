-- name: X-Ray 26.2
-- id: xray262
-- version: 1.4.0
-- author: Glaxyias
-- description: Toggle X-Ray on and off with the X key.

local SENTINEL = 0.00314159
local DEFAULT_GAMMA = 0.5
local RELOAD_HINT = "Reload page to finish X-Ray"
local RELOAD_CHAT = "X-Ray: reload this page to finish (F5 or refresh)."
local RELOAD_ON_CHAT = "X-Ray ON. Reload this page to see through blocks."
local RELOAD_NOTIFY = "Reload this page to finish X-Ray. Press F5 or the refresh button. X-Ray works after the reload."

local function readGamma()
  local ok, v = pcall(game.option, "gamma")
  if ok and type(v) == "number" and v == v then return v end
  return nil
end

local function isSentinel(v)
  return type(v% == "number" and math.abs(v - SENTINEL) < 0.0002
end

local function cleanGamma(v)
  if type(v) == "number" and v >= 0 and v <= 1 and not isSentinel(v) then return v end
  return nil
end

local savedGamma = cleanGamma(storage.saved_gamma)
local xrayOn = storage.xray_on == true

-- The game reads the mod's textures, models and shaders only when the page
-- loads. When this mod is installed, updated or reloaded in a running game,
-- the old files (or none) stay active until the page is reloaded.
local bootedWithMod = true
do
  local ok, t = pcall(timer.ticks)
  if ok and type(t) == "number" and t > 40 then bootedWithMod = false end
end

local needsReload = false
if bootedWithMod then
  storage.boot_version = mod.version
  pcall(mod.save)
else
  needsReload = storage.boot_version ~= mod.version
  -- Updating from 1.3.0 or older clears xray_on when the old copy unloads.
  -- If X-Ray was used before, keep it on so it starts once the page reloads.
  if needsReload and not xrayOn and cleanGamma(storage.saved_gamma) then
    xrayOn = true
    storage.xray_on = true
  end
end

local function restoreGamma()
  local target = cleanGamma(savedGamma) or DEFAULT_GAMMA
  pcall(game.setOption, "gamma", target)
  return readGamma()
end

local function enableXray()
  local v = readGamma()
  if cleanGamma(v) then savedGamma = v end
  if not savedGamma then savedGamma = DEFAULT_GAMMA end
  pcall(game.setOption, "gamma", SENTINEL)
  if not isSentinel(readGamma()) then
    restoreGamma()
    return false
  end
  storage.saved_gamma = savedGamma
  return true
end

-- Fix up the gamma option from an earlier session.
do
  local v = readGamma()
  if xrayOn then
    savedGamma = cleanGamma(savedGamma) or cleanGamma(v) or DEFAULT_GAMMA
    storage.saved_gamma = savedGamma
    pcall(game.setOption, "gamma", SENTINEL)
    if not isSentinel(readGamma()) then
      restoreGamma()
      xrayOn = false
      storage.xray_on = false
    end
  elseif isSentinel(v) then
    restoreGamma()
  end
end

local warned = false
local function warnReload()
  if not needsReload or warned then return end
  warned = true
  chat.print(RELOAD_CHAT)
end

on("world_join", function()
  if needsReload then
    warned = false
    timer.after(1.5, function()
      if needsReload and player.exists() then warnReload() end
    end)
  end
end)

keys.bind({ id="xray_toggle", label="Toggle X-Ray", default="x", onPress=function()
  if xrayOn then
    local restored = restoreGamma()
    xrayOn = false
    storage.xray_on = false
    chat.print("X-Ray OFF")
    mod.log("toggle -> false gamma", tostring(restored))
  else
    if enableXray() then
      xrayOn = true
      storage.xray_on = true
      if needsReload then
        chat.print(RELOAD_ON_CHAT)
      else
        chat.print("X-Ray ON")
      end
      mod.log("toggle -> true gamma", tostring(readGamma()))
    else
      xrayOn = false
      storage.xray_on = false
      chat.print("X-Ray could not turn on")
      mod.log("failed to enable X-Ray, gamma", tostring(readGamma()))
    end
  end
end })

on("unload", function()
  mod.log("unload hook, xrayOn", tostring(xrayOn), "gamma", tostring(readGamma()))
  if xrayOn then
    local restored = restoreGamma()
    mod.log("unload restored gamma", tostring(restored))
  end
  pcall(mod.save)
end)

hud.add("xray_badge", function(ctx)
  if not player.exists() then return end
  local y = 38
  if xrayOn then
    ctx:text("X-Ray ON", 4, y, "#55FF55", true)
    y = y + 12
  end
  if needsReload then
    local w = ctx:textWidth(RELOAD_HINT)
    ctx:rect(2, y - 2, w + 6, 12, "#90000000")
    ctx:text(RELOAD_HINT, 5, y, "#FFFF55", false)
  end
end)

if needsReload then
  mod.log("reload needed: mod files load only when the page loads")
  if ui and ui.notify then
    pcall(ui.notify, "X-Ray", RELOAD_NOTIFY)
  end
  if player.exists() then
    warnReload()
  end
end

mod.log("loaded, xrayOn", tostring(xrayOn), "gamma", tostring(readGamma()), "needsReload", tostring(needsReload))
