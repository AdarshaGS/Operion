package com.operion.storage.api;

import java.time.Duration;

import com.operion.storage.AssetStorageService;
import org.springframework.http.CacheControl;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RestController;

/**
 * Serves an uploaded file to a signed-in member of the organisation that uploaded it (the JWT interceptor covers
 * "/uploads/**", see WebConfig). Another organisation's file and an unknown one both answer 404.
 */
@RestController
public class AssetDownloadController {

	private final AssetStorageService assetStorageService;

	public AssetDownloadController(AssetStorageService assetStorageService) {
		this.assetStorageService = assetStorageService;
	}

	@GetMapping("/uploads/{reference}")
	public ResponseEntity<byte[]> download(@PathVariable String reference) {
		return assetStorageService.read(reference).map(bytes -> ResponseEntity.ok()
				.contentType(contentType(reference))
				.cacheControl(CacheControl.maxAge(Duration.ofMinutes(5)).cachePrivate())
				.varyBy(HttpHeaders.AUTHORIZATION)
				.header("X-Content-Type-Options", "nosniff")
				.header(HttpHeaders.CONTENT_DISPOSITION, ContentDisposition.inline().filename(reference).build().toString())
				.body(bytes)).orElseGet(() -> ResponseEntity.notFound().build());
	}

	private static MediaType contentType(String reference) {
		return switch (reference.substring(reference.lastIndexOf('.') + 1)) {
			case "png" -> MediaType.IMAGE_PNG;
			case "jpg" -> MediaType.IMAGE_JPEG;
			case "pdf" -> MediaType.APPLICATION_PDF;
			default -> MediaType.APPLICATION_OCTET_STREAM;
		};
	}
}
