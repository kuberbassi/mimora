use crate::db::{CategoryCounts, Collection, GifQuery, SearchResponse};
use crate::AppState;
use tauri::{AppHandle, Emitter, State};

#[tauri::command]
#[allow(clippy::too_many_arguments)]
pub fn search_gifs(
    state: State<'_, AppState>,
    query: Option<String>,
    universe: Option<String>,
    vibe: Option<String>,
    source_type: Option<String>,
    favorites_only: Option<bool>,
    recent_only: Option<bool>,
    collection_id: Option<String>,
    limit: Option<usize>,
    offset: Option<usize>,
) -> Result<SearchResponse, String> {
    state.db.search_gifs(&GifQuery {
        query: query.as_deref(),
        universe: universe.as_deref(),
        vibe: vibe.as_deref(),
        source_type: source_type.as_deref(),
        favorites_only: favorites_only.unwrap_or(false),
        recent_only: recent_only.unwrap_or(false),
        collection_id: collection_id.as_deref(),
        limit,
        offset,
    })
}

#[tauri::command]
pub fn get_category_counts(
    state: State<'_, AppState>,
    universe: Option<String>,
    source_type: Option<String>,
) -> Result<CategoryCounts, String> {
    state
        .db
        .get_category_counts(universe.as_deref(), source_type.as_deref())
}

#[tauri::command]
pub fn toggle_favorite(
    app: AppHandle,
    state: State<'_, AppState>,
    gif_id: String,
) -> Result<bool, String> {
    let res = state.db.toggle_favorite(&gif_id)?;
    state.schedule_auto_backup();
    let _ = app.emit("library-changed", ());
    Ok(res)
}

#[tauri::command]
pub fn set_favorite(
    app: AppHandle,
    state: State<'_, AppState>,
    gif_id: String,
    favorite: bool,
) -> Result<bool, String> {
    state.db.set_favorite(&gif_id, favorite)?;
    state.schedule_auto_backup();
    let _ = app.emit("library-changed", ());
    Ok(favorite)
}

#[tauri::command]
pub fn update_gif_metadata(
    app: AppHandle,
    state: State<'_, AppState>,
    gif_id: String,
    title: String,
    universe: String,
    primary_vibe: String,
    tags: Vec<String>,
) -> Result<(), String> {
    state
        .db
        .update_gif_metadata(&gif_id, &title, &universe, &primary_vibe, &tags)?;
    state.schedule_auto_backup();
    let _ = app.emit("library-changed", ());
    Ok(())
}

#[tauri::command]
pub fn delete_gif(app: AppHandle, state: State<'_, AppState>, gif_id: String) -> Result<(), String> {
    state.db.delete_gif(&gif_id)?;
    state.schedule_auto_backup();
    let _ = app.emit("library-changed", ());
    Ok(())
}

#[tauri::command]
pub fn clear_recent_history(app: AppHandle, state: State<'_, AppState>) -> Result<(), String> {
    state.db.clear_recent_history()?;
    state.schedule_auto_backup();
    let _ = app.emit("library-changed", ());
    Ok(())
}

#[tauri::command]
pub fn list_collections(state: State<'_, AppState>) -> Result<Vec<Collection>, String> {
    state.db.list_collections()
}

#[tauri::command]
pub fn create_collection(
    state: State<'_, AppState>,
    name: String,
    description: Option<String>,
) -> Result<Collection, String> {
    let col = state
        .db
        .create_collection(&name, description.as_deref().unwrap_or(""))?;
    state.schedule_auto_backup();
    Ok(col)
}

#[tauri::command]
pub fn add_to_collection(
    state: State<'_, AppState>,
    collection_id: String,
    gif_id: String,
) -> Result<(), String> {
    state.db.add_to_collection(&collection_id, &gif_id)?;
    state.schedule_auto_backup();
    Ok(())
}

#[tauri::command]
pub fn remove_from_collection(
    state: State<'_, AppState>,
    collection_id: String,
    gif_id: String,
) -> Result<(), String> {
    state.db.remove_from_collection(&collection_id, &gif_id)?;
    state.schedule_auto_backup();
    Ok(())
}

#[tauri::command]
pub fn rename_collection(
    state: State<'_, AppState>,
    collection_id: String,
    name: String,
) -> Result<(), String> {
    state.db.rename_collection(&collection_id, &name)?;
    state.schedule_auto_backup();
    Ok(())
}

#[tauri::command]
pub fn delete_collection(state: State<'_, AppState>, collection_id: String) -> Result<(), String> {
    state.db.delete_collection(&collection_id)?;
    state.schedule_auto_backup();
    Ok(())
}
