package com.operion.modules;

import java.util.Arrays;
import java.util.EnumSet;
import java.util.List;
import java.util.Set;
import java.util.stream.Collectors;

import com.operion.organisation.OrganisationRepository;
import org.springframework.stereotype.Service;
import com.operion.common.persistence.PlatformTransactional;

/**
 * Current module state per organisation, folded from the insert-only
 * organisation_module_settings history: the latest row per module wins and a module with
 * no row falls back to {@link AppModule#defaultEnabled()} (on for the core
 * staff modules, off for the optional ones). Read on every request that reaches a module-owned handler (one small
 * indexed query, same cost class as the permission lookup beside it), so a platform-owner
 * toggle takes effect on the very next request with no cache to invalidate.
 */
@Service
public class ModuleAccessService {

	private final OrganisationModuleSettingRepository settingRepository;
	private final OrganisationRepository organisationRepository;

	public ModuleAccessService(OrganisationModuleSettingRepository settingRepository, OrganisationRepository organisationRepository) {
		this.settingRepository = settingRepository;
		this.organisationRepository = organisationRepository;
	}

	@PlatformTransactional(readOnly = true)
	public Set<AppModule> disabledModules(Long organisationId) {
		Set<AppModule> disabled = EnumSet.noneOf(AppModule.class);
		for (AppModule module : AppModule.values()) {
			if (!module.defaultEnabled()) {
				disabled.add(module);
			}
		}
		for (OrganisationModuleSetting setting : settingRepository.findByOrganisationIdOrderByIdAsc(organisationId)) {
			if (setting.isEnabled()) {
				disabled.remove(setting.getModule());
			} else {
				disabled.add(setting.getModule());
			}
		}
		return disabled;
	}

	@PlatformTransactional(readOnly = true)
	public boolean isEnabled(Long organisationId, AppModule module) {
		return !disabledModules(organisationId).contains(module);
	}

	@PlatformTransactional(readOnly = true)
	public List<ModuleState> states(Long organisationId) {
		requireOrganisation(organisationId);
		Set<AppModule> disabled = disabledModules(organisationId);
		return Arrays.stream(AppModule.values()).map(module -> new ModuleState(module, !disabled.contains(module))).toList();
	}

	/**
	 * A no-op (no row written) when the module is already in the requested state, so history only records real changes.
	 * Switching on also switches on whatever the module needs (one history row each, same transaction); switching off is
	 * refused while an enabled module needs this one, so nothing is ever left running without its prerequisite.
	 */
	@PlatformTransactional
	public ModuleState setEnabled(Long organisationId, AppModule module, boolean enabled, String note) {
		requireOrganisation(organisationId);
		Set<AppModule> disabled = disabledModules(organisationId);
		if (disabled.contains(module) != enabled) {
			return new ModuleState(module, enabled);
		}
		if (enabled) {
			for (AppModule needed : AppModule.withDependencies(EnumSet.of(module))) {
				if (needed != module && disabled.contains(needed)) {
					settingRepository.save(new OrganisationModuleSetting(organisationId, needed, true, dependencyNote(module, note)));
				}
			}
		} else {
			String blocking = module.dependents().stream().filter(dependent -> !disabled.contains(dependent))
					.map(AppModule::label).sorted().collect(Collectors.joining(", "));
			if (!blocking.isEmpty()) {
				throw new IllegalStateException("Switch off " + blocking + " first: it needs " + module.label());
			}
		}
		settingRepository.save(new OrganisationModuleSetting(organisationId, module, enabled, note));
		return new ModuleState(module, enabled);
	}

	/** The history note column holds 255 characters, so the caller's note is trimmed to fit after the reason. */
	private static String dependencyNote(AppModule requester, String note) {
		String reason = "Needed by " + requester.label();
		String full = note == null || note.isBlank() ? reason : reason + " (" + note + ")";
		return full.length() <= 255 ? full : full.substring(0, 255);
	}

	@PlatformTransactional(readOnly = true)
	public boolean hasHistory(Long organisationId) {
		return !settingRepository.findByOrganisationIdOrderByIdAsc(organisationId).isEmpty();
	}

	/**
	 * The one write a non-platform caller can trigger: the School Starter Pack choosing the
	 * initial module set at onboarding. Writes an explicit row for every module (so a module
	 * added to the catalogue later does not silently switch on for a pack-configured school)
	 * and refuses once any setting exists - after that, changes stay with the platform owner.
	 */
	@PlatformTransactional
	public void applyInitialSelection(Long organisationId, Set<AppModule> enabled, String note) {
		requireOrganisation(organisationId);
		if (hasHistory(organisationId)) {
			throw new IllegalStateException("Modules were already configured for this organisation; only the platform owner can change them now");
		}
		Set<AppModule> selected = AppModule.withDependencies(enabled);
		for (AppModule module : AppModule.values()) {
			settingRepository.save(new OrganisationModuleSetting(organisationId, module, selected.contains(module), note));
		}
	}

	@PlatformTransactional(readOnly = true)
	public List<OrganisationModuleSetting> history(Long organisationId) {
		requireOrganisation(organisationId);
		return settingRepository.findByOrganisationIdOrderByIdDesc(organisationId);
	}

	private void requireOrganisation(Long organisationId) {
		if (!organisationRepository.existsById(organisationId)) {
			throw new IllegalArgumentException("No organisation with id " + organisationId);
		}
	}

	public record ModuleState(AppModule module, boolean enabled) {
	}
}
