#version 330

layout(std140) uniform LightmapInfo {
    float SkyFactor;
    float BlockFactor;
    float NightVisionFactor;
    float DarknessScale;
    float BossOverlayWorldDarkeningFactor;
    float BrightnessFactor;
    vec3 BlockLightTint;
    vec3 SkyLightColor;
    vec3 AmbientColor;
    vec3 NightVisionColor;
} lightmapInfo;

in vec2 texCoord;

out vec4 fragColor;

float get_brightness(float level) {
    return level / (4.0 - 3.0 * level);
}

vec3 notGamma(vec3 color) {
    float maxComponent = max(max(color.x, color.y), color.z);
    if (maxComponent <= 0.0) {
        return vec3(0.0);
    }
    float maxInverted = 1.0f - maxComponent;
    float maxScaled = 1.0f - maxInverted * maxInverted * maxInverted * maxInverted;
    return color * (maxScaled / maxComponent);
}

float parabolicMixFactor(float level) {
    return (2.0 * level - 1.0) * (2.0 * level - 1.0);
}

void main() {
    // Full Bright 26.2 compatibility: when Full Bright ON sets the gamma option to
    // 0.9876543, return a white lightmap. Full Bright's own shader has the same
    // branch, so both mods work together when both are installed.
    float fullbrightOn = step(abs(lightmapInfo.BrightnessFactor - 0.9876543), 0.0002);
    if (fullbrightOn > 0.5) {
        fragColor = vec4(1.0, 1.0, 1.0, 1.0);
        return;
    }

    // X-Ray toggle: X-Ray ON sets the gamma option to the sentinel value 0.00314159.
    // While on, the lightmap is white with alpha 0.5. The terrain shader reads the
    // alpha as the toggle flag, and white RGB makes buried ores fully bright.
    float xrayOn = step(abs(lightmapInfo.BrightnessFactor - 0.00314159), 0.0002);
    if (xrayOn > 0.5) {
        fragColor = vec4(1.0, 1.0, 1.0, 0.5);
        return;
    }

    // Calculate block and sky brightness levels based on texture coordinates
    float block_level = floor(texCoord.x * 16.0) / 15.0;
    float sky_level = floor(texCoord.y * 16.0) / 15.0;

    float block_brightness = get_brightness(block_level) * lightmapInfo.BlockFactor;
    float sky_brightness = get_brightness(sky_level) * lightmapInfo.SkyFactor;

    // Calculate ambient color with or without night vision
    vec3 nightVisionColor = lightmapInfo.NightVisionColor * lightmapInfo.NightVisionFactor;
    vec3 color = max(lightmapInfo.AmbientColor, nightVisionColor);

    // Add sky light
    color += lightmapInfo.SkyLightColor * sky_brightness;

    // Add block light
    vec3 BlockLightColor = mix(lightmapInfo.BlockLightTint, vec3(1.0), 0.9 * parabolicMixFactor(block_level));
    color += BlockLightColor * block_brightness;

    // Apply boss overlay darkening effect
    color = mix(color, color * vec3(0.7, 0.6, 0.6), lightmapInfo.BossOverlayWorldDarkeningFactor);

    // Apply darkness effect scale
    color = color - vec3(lightmapInfo.DarknessScale);

    // Apply brightness
    color = clamp(color, 0.0, 1.0);
    vec3 notGamma = notGamma(color);
    float brightnessFactor = lightmapInfo.BrightnessFactor;
    color = mix(color, notGamma, brightnessFactor);

    fragColor = vec4(color, 1.0);
}
