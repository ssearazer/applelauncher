package site.applelauncher.capes.mixin;

import net.minecraft.client.player.AbstractClientPlayer;
import net.minecraft.client.resources.PlayerSkin;
import net.minecraft.resources.ResourceLocation;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;
import site.applelauncher.capes.CapeService;

/** Puts the supporter cape on the player's skin (assets/applelauncher/textures/cape/*.png); the elytra keeps its own texture unless it has none. */
@Mixin(AbstractClientPlayer.class)
public abstract class CapeMixin {
    @Inject(method = "getSkin", at = @At("RETURN"), cancellable = true)
    private void applelauncher$cape(CallbackInfoReturnable<PlayerSkin> cir) {
        String cape = CapeService.capeOf(((AbstractClientPlayer) (Object) this).getUUID());
        if (cape == null) return;
        PlayerSkin skin = cir.getReturnValue();
        ResourceLocation tex = ResourceLocation.tryParse("applelauncher:textures/cape/" + cape + ".png");
        cir.setReturnValue(new PlayerSkin(skin.texture(), skin.textureUrl(), tex, skin.elytraTexture() != null ? skin.elytraTexture() : tex, skin.model(), skin.secure()));
    }
}
