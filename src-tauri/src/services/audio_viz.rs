use super::*;

pub fn setup_audio_visualization(app_handle: AppHandle) {
    std::thread::spawn(move || {
        use windows::Win32::Media::Audio::{
            eConsole, eRender, IAudioCaptureClient, IAudioClient, IMMDevice, IMMDeviceEnumerator,
            AUDCLNT_SHAREMODE_SHARED, AUDCLNT_STREAMFLAGS_LOOPBACK, WAVEFORMATEX,
            WAVEFORMATEXTENSIBLE,
        };
        use windows::Win32::System::Com::{
            CoCreateInstance, CoTaskMemFree, CLSCTX_ALL,
        };
        struct CoTaskMemGuard<T>(*mut T);
        impl<T> Drop for CoTaskMemGuard<T> {
            fn drop(&mut self) {
                if !self.0.is_null() {
                    unsafe {
                        CoTaskMemFree(Some(self.0 as *const _));
                    }
                }
            }
        }
        unsafe {
            let _com = crate::utils::ComGuard::new_sta();

            const NUM_BANDS: usize = 5;
            const WAVE_FORMAT_IEEE_FLOAT: u16 = 3;
            const WAVE_FORMAT_EXTENSIBLE: u16 = 0xFFFE;
            const IEEE_FLOAT_SUBFORMAT: windows::core::GUID =
                windows::core::GUID::from_u128(0x00000003_0000_0010_8000_00aa00389b71);
            let mut max_band_energies = [0.01f32; NUM_BANDS];
            let mut prev_values = [0.1f32; NUM_BANDS];

            loop {
                let _: Result<(), String> = (|| {
                    let enumerator: IMMDeviceEnumerator = CoCreateInstance(
                        &windows::Win32::Media::Audio::MMDeviceEnumerator,
                        None,
                        CLSCTX_ALL,
                    )
                    .map_err(|e| format!("CoCreateInstance failed: {:?}", e))?;

                    let device: IMMDevice =
                        enumerator
                            .GetDefaultAudioEndpoint(eRender, eConsole)
                            .map_err(|e| format!("GetDefaultAudioEndpoint failed: {:?}", e))?;

                    let current_id_str = if let Ok(id) = device.GetId() {
                        let id_str = windows::core::PCWSTR::from_raw(id.0)
                            .to_string()
                            .unwrap_or_default();
                        CoTaskMemFree(Some(id.0 as *const _));
                        id_str
                    } else {
                        String::new()
                    };

                    let audio_client: IAudioClient = device
                        .Activate(CLSCTX_ALL, None)
                        .map_err(|e| format!("Activate failed: {:?}", e))?;

                    let format_raw: *mut WAVEFORMATEX = audio_client
                        .GetMixFormat()
                        .map_err(|e| format!("GetMixFormat failed: {:?}", e))?;
                    let format_guard = CoTaskMemGuard(format_raw);
                    let format_ptr = format_guard.0;

                    let channels = (*format_ptr).nChannels as usize;
                    let bits_per_sample = (*format_ptr).wBitsPerSample;
                    let bytes_per_sample = (bits_per_sample / 8) as usize;
                    let w_format_tag = (*format_ptr).wFormatTag;
                    let is_float = if w_format_tag == WAVE_FORMAT_IEEE_FLOAT {
                        true
                    } else if w_format_tag == WAVE_FORMAT_EXTENSIBLE {
                        let ext = &*(format_ptr as *const WAVEFORMATEXTENSIBLE);
                        let sub = std::ptr::addr_of!(ext.SubFormat).read_unaligned();
                        sub == IEEE_FLOAT_SUBFORMAT
                    } else {
                        false
                    };

                    if bytes_per_sample == 0 || channels == 0 || bytes_per_sample > 4 {
                        return Err(format!(
                            "Invalid audio format: channels={}, bits={}",
                            channels, bits_per_sample
                        ));
                    }

                    let buffer_duration = 10_000_000i64;
                    audio_client
                        .Initialize(
                            AUDCLNT_SHAREMODE_SHARED,
                            AUDCLNT_STREAMFLAGS_LOOPBACK,
                            buffer_duration,
                            0,
                            format_ptr,
                            Some(std::ptr::null()),
                        )
                        .map_err(|e| format!("Initialize failed: {:?}", e))?;

                    drop(format_guard);

                    let capture_client: IAudioCaptureClient = audio_client
                        .GetService()
                        .map_err(|e| format!("GetService failed: {:?}", e))?;

                    audio_client
                        .Start()
                        .map_err(|e| format!("Start failed: {:?}", e))?;

                    const FFT_SIZE: usize = 512;
                    let mut fft_buffer = vec![0.0f32; FFT_SIZE];
                    let mut fft_input: Vec<rustfft::num_complex::Complex<f32>> =
                        vec![rustfft::num_complex::Complex::new(0.0, 0.0); FFT_SIZE];
                    let mut buffer_pos = 0;

                    let mut planner = rustfft::FftPlanner::<f32>::new();
                    let fft = planner.plan_fft_forward(FFT_SIZE);

                    let mut last_device_check = std::time::Instant::now();
                    let mut last_emit_time = std::time::Instant::now() - std::time::Duration::from_millis(100);
                    loop {
                        std::thread::sleep(std::time::Duration::from_millis(32));

                        if last_device_check.elapsed().as_secs() >= 2 {
                            last_device_check = std::time::Instant::now();
                            if let Ok(new_device) =
                                enumerator.GetDefaultAudioEndpoint(eRender, eConsole)
                            {
                                if let Ok(new_id) = new_device.GetId() {
                                    let new_str = windows::core::PCWSTR::from_raw(new_id.0)
                                        .to_string()
                                        .unwrap_or_default();
                                    CoTaskMemFree(Some(new_id.0 as *const _));
                                    if current_id_str != new_str {
                                        return Err("Default device changed".into());
                                    }
                                }
                            }
                        }

                        // Skip all heavy processing if visualizer is disabled, nothing is playing, or notch is not visible
                        let viz_enabled = crate::utils::get_setting_str(&app_handle, "zenith-media-visualizer-enabled")
                            .or_else(|| crate::utils::get_setting_str(&app_handle, "zenith-visualizer-enabled"))
                            .map(|s| s != "false")
                            .unwrap_or(true);
                        let notch_visible = NOTCH_IS_VISIBLE.load(Ordering::Relaxed);
                        let is_playing = ANY_MEDIA_PLAYING.load(Ordering::Relaxed);
                        if !viz_enabled || !notch_visible || !is_playing {
                            std::thread::sleep(std::time::Duration::from_millis(250));
                            // Still clear any packets
                            while let Ok(len) = capture_client.GetNextPacketSize() {
                                if len == 0 {
                                    break;
                                }
                                let mut data_ptr: *mut u8 = std::ptr::null_mut();
                                let mut num_frames = 0u32;
                                let mut flags = 0u32;
                                if capture_client
                                    .GetBuffer(
                                        &mut data_ptr,
                                        &mut num_frames,
                                        &mut flags,
                                        None,
                                        None,
                                    )
                                    .is_err()
                                {
                                    return Err("Device invalidated".into());
                                }
                                let _ = capture_client.ReleaseBuffer(num_frames);
                            }
                            continue;
                        }

                        let mut device_invalidated = false;
                        loop {
                            let packet_length = match capture_client.GetNextPacketSize() {
                                Ok(len) => len,
                                Err(_) => {
                                    device_invalidated = true;
                                    break;
                                }
                            };
                            if packet_length == 0 {
                                break;
                            }
                            let mut data_ptr: *mut u8 = std::ptr::null_mut();
                            let mut num_frames = 0u32;
                            let mut flags = 0u32;

                            if capture_client
                                .GetBuffer(&mut data_ptr, &mut num_frames, &mut flags, None, None)
                                .is_err()
                            {
                                device_invalidated = true;
                                break;
                            }

                            let silent = (flags & 2) != 0;
                            if !silent
                                && !data_ptr.is_null()
                                && num_frames > 0
                                && bytes_per_sample > 0
                                && channels > 0
                            {
                                let stride = channels * bytes_per_sample;
                                for frame in 0..num_frames as usize {
                                    let frame_offset = frame * stride;
                                    let mut sample_sum = 0.0f32;
                                    for ch in 0..channels {
                                        let sample_offset = frame_offset + ch * bytes_per_sample;
                                        let sample_f32: f32 = match (bytes_per_sample, is_float) {
                                            (4, true) => {
                                                *(data_ptr.add(sample_offset) as *const f32)
                                            }
                                            (4, false) => {
                                                (*(data_ptr.add(sample_offset) as *const i32) as f32)
                                                    / 2_147_483_648.0
                                            }
                                            (2, _) => {
                                                (*(data_ptr.add(sample_offset) as *const i16) as f32)
                                                    / 32768.0
                                            }
                                            _ => 0.0,
                                        };
                                        sample_sum += sample_f32;
                                    }
                                    let normalized = sample_sum / channels as f32;
                                    if buffer_pos < FFT_SIZE {
                                        let window = 0.5
                                            * (1.0
                                                - (2.0 * std::f32::consts::PI * buffer_pos as f32
                                                    / FFT_SIZE as f32)
                                                    .cos());
                                        fft_buffer[buffer_pos] = normalized * window;
                                        buffer_pos += 1;
                                    }
                                    if buffer_pos >= FFT_SIZE {
                                        // Run FFT on the windowed buffer
                                        for (i, &sample) in fft_buffer.iter().enumerate() {
                                            fft_input[i] =
                                                rustfft::num_complex::Complex::new(sample, 0.0);
                                        }
                                        fft.process(&mut fft_input);

                                        let band_ranges =
                                            [(1, 2), (2, 6), (6, 18), (18, 60), (60, 200)];
                                        let mut output = [0.0f32; NUM_BANDS];
                                        for (band_idx, &(bin_start, bin_end)) in
                                            band_ranges.iter().enumerate()
                                        {
                                            let mut total_mag = 0.0f32;
                                            let mut count = 0u32;
                                            let end = bin_end.min(FFT_SIZE / 2);
                                            if bin_start < end {
                                                for val in &fft_input[bin_start..end] {
                                                    total_mag += val.norm();
                                                    count += 1;
                                                }
                                            }
                                            let avg_mag = total_mag / count.max(1) as f32;
                                            let mut scaled_mag = avg_mag;
                                            let weighting = [1.2, 1.2, 1.5, 2.8, 5.0];
                                            scaled_mag *= weighting[band_idx];
                                            if scaled_mag > max_band_energies[band_idx] {
                                                max_band_energies[band_idx] = scaled_mag;
                                            } else {
                                                max_band_energies[band_idx] *= 0.99;
                                            }
                                            let target = (scaled_mag
                                                / max_band_energies[band_idx].max(0.12))
                                            .min(1.0)
                                            .powf(0.75);
                                            let is_rising = target > prev_values[band_idx];
                                            let smooth_factor = if is_rising { 0.10 } else { 0.20 };
                                            output[band_idx] = prev_values[band_idx]
                                                * smooth_factor
                                                + target * (1.0 - smooth_factor);
                                            output[band_idx] = output[band_idx].clamp(0.18, 1.0);
                                            prev_values[band_idx] = output[band_idx];
                                        }
                                        let now = std::time::Instant::now();
                                        if now.duration_since(last_emit_time) >= std::time::Duration::from_millis(45) {
                                            last_emit_time = now;
                                            let _ = app_handle.emit_to(
                                                "main",
                                                "audio-visualization",
                                                AudioVisualizationData {
                                                    frequencies: output.to_vec(),
                                                },
                                            );
                                        }
                                        buffer_pos = 0;
                                    }
                                }
                            }
                            let _ = capture_client.ReleaseBuffer(num_frames);
                        }

                        if device_invalidated {
                            return Err("Device invalidated".into());
                        }
                    }
                })();

                // Wait before retrying (increased to 2500ms to allow Windows to fully update default endpoint)
                std::thread::sleep(std::time::Duration::from_millis(2500));
            }
            // if com_initialized { CoUninitialize(); }
        }
    });
}
